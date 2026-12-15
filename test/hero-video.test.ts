import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { HeroVideo, HERO_VIDEO_MEDIA } from "@/components/hero/HeroVideo";
import { optimizeMp4ForWeb } from "@/lib/media/mp4-optimize";
import { exactLengthStream } from "@/lib/media/serve";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Hero video: fast start, streamed ranges, early loading ---");

/* ------------------------------------------------------- synthetic MP4 --- */

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const box = (type: string, ...payload: number[][]) => {
  const body = payload.flat();
  return [...be32(8 + body.length), ...ascii(type), ...body];
};
const full = (type: string, ...payload: number[][]) => box(type, [0, 0, 0, 0], ...payload); // version 0, flags 0

/** A track whose samples are `sizes`, in chunks of `perChunk`, at the given chunk offsets. */
function trak(handler: "vide" | "soun", sizes: number[], perChunk: number, offsets: number[]) {
  const stsc = full("stsc", be32(1), be32(1), be32(perChunk), be32(1));
  const stsz = full("stsz", be32(0), be32(sizes.length), ...sizes.map(be32));
  const stco = full("stco", be32(offsets.length), ...offsets.map(be32));
  const stbl = box("stbl", stsc, stsz, stco);
  const hdlr = full("hdlr", be32(0), ascii(handler), be32(0), be32(0), be32(0), [0]);
  return box("trak", box("mdia", hdlr, box("minf", stbl)));
}

/**
 * ftyp, mdat (video A1 A2 | audio B1 | video A3 A4 | audio B2), moov at the end:
 * the layout most phone and AI-generated clips have.
 */
function slowStartMp4() {
  const ftyp = box("ftyp", ascii("isom"), be32(512), ascii("isomavc1"));
  const A = [[1, 1, 1, 1, 1], [2, 2, 2], [3, 3, 3, 3], [4, 4]]; // video samples
  const B = [[9, 9, 9, 9, 9, 9], [8, 8, 8]]; // audio samples
  const payload = [...A[0], ...A[1], ...B[0], ...A[2], ...A[3], ...B[1]];
  const mdatStart = ftyp.length;
  const dataStart = mdatStart + 8;
  const v1 = dataStart;
  const b1 = v1 + A[0].length + A[1].length;
  const v2 = b1 + B[0].length;
  const b2 = v2 + A[2].length + A[3].length;
  const video = trak("vide", [5, 3, 4, 2], 2, [v1, v2]);
  const audio = trak("soun", [6, 3], 1, [b1, b2]);
  const moov = box("moov", full("mvhd", new Array(96).fill(0)), video, audio);
  return { bytes: new Uint8Array([...ftyp, ...box("mdat", payload), ...moov]), videoBytes: [...A.flat()] };
}

/** Top-level boxes, and the chunk offsets of every stco, of an MP4 (test helper). */
function inspect(d: Uint8Array) {
  const view = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const top: string[] = [];
  for (let at = 0; at < d.length; at += view.getUint32(at)) top.push(String.fromCharCode(...d.subarray(at + 4, at + 8)));
  const tables: number[][] = [];
  for (let i = 0; i + 4 <= d.length; i++) {
    if (String.fromCharCode(...d.subarray(i, i + 4)) !== "stco") continue;
    const n = view.getUint32(i + 8);
    tables.push(Array.from({ length: n }, (_, k) => view.getUint32(i + 12 + k * 4)));
  }
  const handlers: string[] = [];
  for (let i = 0; i + 4 <= d.length; i++) if (String.fromCharCode(...d.subarray(i, i + 4)) === "hdlr") handlers.push(String.fromCharCode(...d.subarray(i + 12, i + 16)));
  return { top, tables, handlers };
}

console.log("1. Upload: MP4s become fast start, without the audio nobody hears (lossless)...");
{
  const { bytes, videoBytes } = slowStartMp4();
  assert.deepEqual(inspect(bytes).top, ["ftyp", "mdat", "moov"], "fixture: index at the end");
  const r = optimizeMp4ForWeb(bytes);
  assert.equal(r.changed, true);
  assert.equal(r.movedIndexToFront, true);
  assert.equal(r.removedTracks, 1);
  const out = inspect(r.bytes);
  assert.deepEqual(out.top, ["ftyp", "moov", "mdat"], "index first: playback can start after the first bytes");
  assert.deepEqual(out.handlers, ["vide"], "only the video track is kept");
  // The video samples, byte for byte, at the offsets the new index states.
  const [offsets] = out.tables;
  assert.equal(offsets.length, 2);
  const chunk0 = [...r.bytes.subarray(offsets[0], offsets[0] + 8)];
  const chunk1 = [...r.bytes.subarray(offsets[1], offsets[1] + 6)];
  assert.deepEqual([...chunk0, ...chunk1], videoBytes, "video samples copied unchanged, offsets point at them");
  assert.ok(r.bytes.length < bytes.length, "smaller: audio bytes removed");
  assert.equal(optimizeMp4ForWeb(r.bytes).changed, false, "already optimized: unchanged (idempotent)");

  // Never breaks an upload: anything unexpected is returned as it came.
  for (const [label, input] of [
    ["WebM / not an MP4", new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])],
    ["truncated", bytes.subarray(0, bytes.length - 10)],
    ["empty", new Uint8Array()],
    ["unknown top-level box", new Uint8Array([...bytes, ...box("zzzz", [1, 2, 3])])],
  ] as const) {
    const kept = optimizeMp4ForWeb(input);
    assert.equal(kept.changed, false, label);
    assert.equal(kept.bytes, input, `${label}: original bytes`);
  }
  const route = read("src/app/api/admin/media/upload/route.ts");
  assert.match(route, /if \(check\.kind === "video" && file\.type === "video\/mp4"\) \{\s+const optimized = optimizeMp4ForWeb\(bytes\);\s+if \(optimized\.changed\) bytes = optimized\.bytes;/, "applied to MP4 uploads");
  assert.match(route, /sizeBytes: bytes\.length/, "the stored size is recorded");
  console.log("   ✓ fast start, video only, samples unchanged, idempotent, never breaks an upload");
}

console.log("2. /media ranges are streamed with an exact length (first bytes leave at once)...");
{
  const source = (chunks: number[][]) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const ch of chunks) c.enqueue(new Uint8Array(ch));
        c.close();
      },
    });
  const collect = async (s: ReadableStream<Uint8Array>) => [...new Uint8Array(await new Response(s).arrayBuffer())];
  assert.deepEqual(await collect(exactLengthStream(source([[1, 2], [3, 4, 5], [6]]), 4)), [1, 2, 3, 4], "extra bytes dropped");
  assert.deepEqual(await collect(exactLengthStream(source([[1, 2], [3]]), 3)), [1, 2, 3], "exact");
  await assert.rejects(() => collect(exactLengthStream(source([[1, 2]]), 5)), /Short read/, "short read errors (never a body shorter than Content-Length)");
  const serve = read("src/lib/media/serve.ts");
  assert.match(serve, /return new Response\(exactLengthStream\(obj\.body, length\), \{ status: 206, headers: h \}\);/, "206 slices are streamed");
  assert.doesNotMatch(serve, /readAll\(/, "no buffering of a whole slice before the first byte");
  console.log("   ✓ exact Content-Length, streamed, short reads fail loudly");
}

console.log("3. The hero video is in the server HTML (downloads before the JavaScript runs)...");
{
  const html = renderToString(createElement(HeroVideo, { desktopSrc: "/media/hero/d.mp4", mobileSrc: "/media/hero/m.webm", desktopPosition: "50% 50%", mobilePosition: "5% 76%" }));
  assert.match(html, /^<video /, "rendered on the server");
  for (const attr of ["autoPlay", "muted", "loop", "playsInline"]) assert.match(html, new RegExp(` ${attr}=""`), `${attr}: autoplay policy satisfied before hydration`);
  assert.match(html, /preload="auto"/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /opacity-0/, "hidden until it plays: the poster image stays visible");
  assert.match(html, /<source src="\/media\/hero\/m\.webm" media="\(max-width: 639px\) and \(prefers-reduced-motion: no-preference\)" type="video\/webm"\/>/, "phones: the mobile video only");
  assert.match(html, /<source src="\/media\/hero\/d\.mp4" media="\(min-width: 640px\) and \(prefers-reduced-motion: no-preference\)" type="video\/mp4"\/>/, "wider screens: the desktop video only");
  assert.ok(html.indexOf("m.webm") < html.indexOf("d.mp4"), "mobile first (browsers that ignore media pick it; corrected once interactive)");
  assert.equal(HERO_VIDEO_MEDIA.mobile.includes("no-preference") && HERO_VIDEO_MEDIA.desktop.includes("no-preference"), true, "reduced motion: no source matches, nothing downloads");
  assert.equal((html.match(/<source /g) ?? []).length, 2);

  const desktopOnly = renderToString(createElement(HeroVideo, { desktopSrc: "/media/hero/d.mp4", desktopPosition: "50% 50%", mobilePosition: "50% 50%" }));
  assert.equal((desktopOnly.match(/<source /g) ?? []).length, 1, "no mobile video: phones get no source (never the desktop video)");
  assert.doesNotMatch(desktopOnly, /max-width: 639px/);
  assert.equal(renderToString(createElement(HeroVideo, { desktopPosition: "50% 50%", mobilePosition: "50% 50%" })), "", "no video set: nothing rendered");

  const video = read("src/components/hero/HeroVideo.tsx");
  assert.match(video, /onPlaying: \(\) => setPlaying\(true\)/, "revealed only once playing (autoplay blocked: poster stays)");
  assert.match(video, /if \(!el\.paused && el\.readyState >= 2\) setPlaying\(true\);/, "a frame that played before hydration is shown");
  assert.match(video, /\(expected && picked && !sameUrl\(picked, expected\)\) \|\| \(!expected && picked\)/, "wrong or unwanted source corrected once interactive");
  // Regression (live site, Hero Slides): a <source> whose media does not match fires "error" when skipped, and React
  // passed it to the <video>'s onError, which removed the video 2 ms after it was added. Only a real failure counts now.
  assert.match(video, /<video key="sources" \{\.\.\.common\} data-hero-video="auto">/, "no onError on the <video> with <source> children");
  assert.doesNotMatch(video.slice(video.indexOf("const common = {"), video.indexOf("if (mode === \"explicit\")")), /onError/, "shared props carry no onError");
  assert.match(video, /e\.stopPropagation\(\);\s+if \(window\.matchMedia\(e\.currentTarget\.media\)\.matches\) setFailed\(true\);/, "a skipped source is not a failure");
  assert.match(video, /src=\{expected\} onError=\{\(\) => setFailed\(true\)\}/, "single-src mode: an error is a real failure");
  assert.match(video, /autoPlay: active,/, "a preloading (next) slide's video does not start playing");
  assert.match(video, /onCanPlay: \(e: SyntheticEvent<HTMLVideoElement>\) => \{\s+const el = e\.currentTarget;\s+if \(shouldPlay && el\.paused\) void el\.play\(\)/, "starts as soon as it can when its slide is shown");
  const inactive = renderToString(createElement(HeroVideo, { desktopSrc: "/media/hero/d.mp4", desktopPosition: "50% 50%", mobilePosition: "50% 50%", active: false }));
  assert.doesNotMatch(inactive, / autoPlay=""/, "inactive: loads (preload) without autoplay");
  assert.match(inactive, /preload="auto"/);
  console.log("   ✓ server-rendered, muted/inline/autoplay, per-screen sources, reduced motion, poster until playing");
}

console.log("All hero video tests passed.");
