/**
 * Lossless MP4 preparation for muted background videos (pure, no dependencies).
 *
 * Two problems make an uploaded MP4 slow to start on the website:
 *
 *   1. "moov at the end": many tools write the index (moov) after the media
 *      data (mdat). A browser cannot show a single frame until it has the index,
 *      so it must download the whole file (or seek to its end first) before
 *      playback can start.
 *   2. Audio nobody hears: hero videos always play muted, but the audio track
 *      is still downloaded with the picture.
 *
 * `optimizeMp4ForWeb` rewrites the file as ftyp + moov + mdat ("fast start"),
 * keeping only the video track(s). Every video sample is copied byte for byte
 * (no re-encoding, no quality change); only the chunk offsets in the index are
 * updated. Anything unexpected (fragmented MP4, unknown top-level boxes,
 * offsets outside the file, no video track) returns the original bytes
 * unchanged, so an upload is never broken by this step.
 */

interface Box {
  type: string;
  start: number;
  /** Start of the payload (after the size/type header). */
  body: number;
  end: number;
}

export interface Mp4OptimizeResult {
  bytes: Uint8Array;
  changed: boolean;
  /** Why the original was kept, or what was done (for logs and tests). */
  reason: string;
  removedTracks: number;
  movedIndexToFront: boolean;
}

const KEEP_TOP_LEVEL = new Set(["ftyp", "moov", "mdat", "free", "skip", "wide"]);

const u32 = (d: Uint8Array, at: number) => ((d[at] << 24) >>> 0) + (d[at + 1] << 16) + (d[at + 2] << 8) + d[at + 3];
const u64 = (d: Uint8Array, at: number) => u32(d, at) * 2 ** 32 + u32(d, at + 4);
const type4 = (d: Uint8Array, at: number) => String.fromCharCode(d[at], d[at + 1], d[at + 2], d[at + 3]);
function setU32(d: Uint8Array, at: number, v: number) {
  d[at] = (v >>> 24) & 0xff;
  d[at + 1] = (v >>> 16) & 0xff;
  d[at + 2] = (v >>> 8) & 0xff;
  d[at + 3] = v & 0xff;
}
function setU64(d: Uint8Array, at: number, v: number) {
  setU32(d, at, Math.floor(v / 2 ** 32));
  setU32(d, at + 4, v >>> 0);
}

/** The boxes directly inside [start, end), or null when they do not tile it exactly. */
function children(d: Uint8Array, start: number, end: number): Box[] | null {
  const out: Box[] = [];
  let at = start;
  while (at < end) {
    if (at + 8 > end) return null;
    let size = u32(d, at);
    let header = 8;
    if (size === 1) {
      if (at + 16 > end) return null;
      size = u64(d, at + 8);
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header || at + size > end) return null;
    out.push({ type: type4(d, at + 4), start: at, body: at + header, end: at + size });
    at += size;
  }
  return out;
}

const find = (boxes: Box[] | null, type: string) => boxes?.find((b) => b.type === type);

interface TrackChunks {
  /** Offset table box (stco or co64) and where its entries start. */
  table: { type: "stco" | "co64"; entries: number; count: number };
  /** Each chunk's original byte range in the file. */
  chunks: { offset: number; size: number }[];
}

/** Chunk ranges of one track, from its sample table, or null when it cannot be read safely. */
function trackChunks(d: Uint8Array, stbl: Box): TrackChunks | null {
  const kids = children(d, stbl.body, stbl.end);
  const stsc = find(kids, "stsc");
  const stsz = find(kids, "stsz");
  const stco = find(kids, "stco") ?? find(kids, "co64");
  if (!stsc || !stsz || !stco) return null;

  const chunkCount = u32(d, stco.body + 4);
  const wide = stco.type === "co64";
  if (stco.body + 8 + chunkCount * (wide ? 8 : 4) > stco.end) return null;
  const offsets: number[] = [];
  for (let i = 0; i < chunkCount; i++) offsets.push(wide ? u64(d, stco.body + 8 + i * 8) : u32(d, stco.body + 8 + i * 4));

  const fixedSize = u32(d, stsz.body + 4);
  const sampleCount = u32(d, stsz.body + 8);
  if (fixedSize === 0 && stsz.body + 12 + sampleCount * 4 > stsz.end) return null;
  const sampleSize = (i: number) => (fixedSize !== 0 ? fixedSize : u32(d, stsz.body + 12 + i * 4));

  const entryCount = u32(d, stsc.body + 4);
  if (stsc.body + 8 + entryCount * 12 > stsc.end || entryCount === 0) return null;
  const runs: { first: number; perChunk: number }[] = [];
  for (let i = 0; i < entryCount; i++) runs.push({ first: u32(d, stsc.body + 8 + i * 12), perChunk: u32(d, stsc.body + 12 + i * 12) });

  const chunks: { offset: number; size: number }[] = [];
  let sample = 0;
  for (let c = 1, r = 0; c <= chunkCount; c++) {
    while (r + 1 < runs.length && runs[r + 1].first <= c) r++;
    let size = 0;
    for (let s = 0; s < runs[r].perChunk; s++, sample++) {
      if (sample >= sampleCount) return null;
      size += sampleSize(sample);
    }
    chunks.push({ offset: offsets[c - 1], size });
  }
  if (sample !== sampleCount) return null;
  return { table: { type: wide ? "co64" : "stco", entries: stco.body + 8, count: chunkCount }, chunks };
}

const keep = (bytes: Uint8Array, reason: string): Mp4OptimizeResult => ({ bytes, changed: false, reason, removedTracks: 0, movedIndexToFront: false });

/**
 * Rewrites an MP4 as "fast start" with only its video track(s) (lossless).
 * Returns the original bytes, unchanged, whenever the file is not a plain MP4
 * this function fully understands.
 */
export function optimizeMp4ForWeb(input: Uint8Array): Mp4OptimizeResult {
  const top = children(input, 0, input.length);
  if (!top || top[0]?.type !== "ftyp") return keep(input, "not a plain MP4");
  if (top.some((b) => !KEEP_TOP_LEVEL.has(b.type))) return keep(input, "unsupported top-level box");
  const moov = top.filter((b) => b.type === "moov");
  const mdats = top.filter((b) => b.type === "mdat");
  if (moov.length !== 1 || mdats.length === 0) return keep(input, "no single index and media data");
  const moovKids = children(input, moov[0].body, moov[0].end);
  if (!moovKids) return keep(input, "unreadable index");
  if (moovKids.some((b) => b.type === "mvex")) return keep(input, "fragmented MP4");

  // Video tracks (handler "vide"), with their chunk ranges.
  const traks = moovKids.filter((b) => b.type === "trak");
  const video: { trak: Box; chunks: TrackChunks }[] = [];
  for (const trak of traks) {
    const mdia = find(children(input, trak.body, trak.end), "mdia");
    const mdiaKids = mdia ? children(input, mdia.body, mdia.end) : null;
    const hdlr = find(mdiaKids, "hdlr");
    if (!hdlr || type4(input, hdlr.body + 8) !== "vide") continue;
    const minf = find(mdiaKids, "minf");
    const stbl = minf ? find(children(input, minf.body, minf.end), "stbl") : undefined;
    const chunks = stbl ? trackChunks(input, stbl) : null;
    if (!chunks) return keep(input, "unreadable video sample table");
    video.push({ trak, chunks });
  }
  if (video.length === 0) return keep(input, "no video track");

  // Every chunk must lie inside a media data box.
  const inMdat = (o: number, s: number) => mdats.some((m) => o >= m.body && o + s <= m.end);
  if (video.some((v) => v.chunks.chunks.some((c) => !inMdat(c.offset, c.size)))) return keep(input, "chunk outside media data");

  const removedTracks = traks.length - video.length;
  const indexFirst = top.indexOf(moov[0]) < top.indexOf(mdats[0]);
  const freeBoxes = top.some((b) => b.type !== "ftyp" && b.type !== "moov" && b.type !== "mdat");
  if (removedTracks === 0 && indexFirst && mdats.length === 1 && !freeBoxes) return keep(input, "already optimized");

  // New index: moov without the non-video tracks (the kept tracks' bytes are unchanged until the offsets are patched).
  const keptKids = moovKids.filter((b) => b.type !== "trak" || video.some((v) => v.trak === b));
  const moovSize = 8 + keptKids.reduce((n, b) => n + (b.end - b.start), 0);
  const ftyp = top[0];
  const ftypSize = ftyp.end - ftyp.start;

  // New media data: the kept chunks in their original file order (keeps the interleaving).
  const all = video.flatMap((v, t) => v.chunks.chunks.map((c, i) => ({ ...c, track: t, index: i }))).sort((a, b) => a.offset - b.offset);
  const payload = all.reduce((n, c) => n + c.size, 0);
  const mdatHeader = payload + 8 > 0xffffffff ? 16 : 8;
  const dataStart = ftypSize + moovSize + mdatHeader;
  const out = new Uint8Array(dataStart + payload);

  out.set(input.subarray(ftyp.start, ftyp.end), 0);
  setU32(out, ftypSize, moovSize);
  out.set([0x6d, 0x6f, 0x6f, 0x76], ftypSize + 4); // "moov"
  let at = ftypSize + 8;
  // Where each kept track's offset table lands in the new file.
  const tableAt = new Map<number, number>();
  for (const b of keptKids) {
    out.set(input.subarray(b.start, b.end), at);
    const v = video.findIndex((x) => x.trak === b);
    if (v >= 0) tableAt.set(v, at + (video[v].chunks.table.entries - b.start));
    at += b.end - b.start;
  }
  if (mdatHeader === 8) setU32(out, at, payload + 8);
  else {
    setU32(out, at, 1);
    setU64(out, at + 8, payload + 16);
  }
  out.set([0x6d, 0x64, 0x61, 0x74], at + 4); // "mdat"

  let write = dataStart;
  for (const c of all) {
    out.set(input.subarray(c.offset, c.offset + c.size), write);
    const { table } = video[c.track].chunks;
    const entry = tableAt.get(c.track)! + c.index * (table.type === "co64" ? 8 : 4);
    if (table.type === "co64") setU64(out, entry, write);
    else if (write > 0xffffffff) return keep(input, "offsets too large for the index");
    else setU32(out, entry, write);
    write += c.size;
  }

  return { bytes: out, changed: true, reason: `fast start${removedTracks ? `, ${removedTracks} non-video track(s) removed` : ""}`, removedTracks, movedIndexToFront: !indexFirst };
}
