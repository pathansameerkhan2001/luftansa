import "server-only";
import { unstable_cache } from "next/cache";
import sharp from "sharp";
import { getMediaStorage } from "./storage";

/** Image headers (PNG IHDR, JPEG SOF, WebP VP8X) sit well inside the first bytes of the file. */
const HEADER_BYTES = 256 * 1024;

/** Width ÷ height as displayed (EXIF rotation applied, like the /media resizer). Throws when unknown. */
async function readAspect(key: string): Promise<number> {
  const storage = getMediaStorage();
  if (!storage) throw new Error("no media storage");
  // Header bytes first; the whole file only if the header alone cannot be read.
  for (const range of [{ start: 0, end: HEADER_BYTES - 1 }, undefined]) {
    try {
      const obj = await storage.read(key, range);
      if (!obj) throw new Error(`not found: ${key}`);
      const bytes = new Uint8Array(await new Response(obj.body).arrayBuffer());
      const meta = await sharp(bytes).metadata();
      if (meta.width && meta.height) {
        const rotated = (meta.orientation ?? 1) >= 5; // 90°/270° EXIF orientations swap the sides
        return rotated ? meta.height / meta.width : meta.width / meta.height;
      }
    } catch (e) {
      if (!range) throw e;
    }
  }
  throw new Error(`no dimensions: ${key}`);
}

/**
 * Aspect ratio of a stored Media Library image, or undefined when it cannot be
 * read. Cached per key (keys are immutable, timestamped uploads); failures are
 * not cached, so a temporary storage problem is retried on the next render.
 */
export async function getImageAspect(key: string): Promise<number | undefined> {
  try {
    return await unstable_cache(() => readAspect(key), ["media-image-aspect", key], { revalidate: 60 * 60 * 24 * 30 })();
  } catch (e) {
    console.error("[media] image aspect unavailable:", key, (e as Error).message);
    return undefined;
  }
}
