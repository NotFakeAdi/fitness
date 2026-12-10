/**
 * Client-side compression for progress photos (they stay on this device):
 * resize to at most 1080 px on the longest edge and encode WebP 0.8, or JPEG
 * 0.85 where WebP encoding is unsupported (older Safari). EXIF orientation is
 * applied while decoding. The original is kept when anything fails or the
 * result would not be smaller.
 */

export const PHOTO_MAX_EDGE = 1080;
export const WEBP_QUALITY = 0.8;
export const JPEG_QUALITY = 0.85;

/** Target size that fits within `maxEdge` on the longest side, never upscaling. */
export function fitWithin(width: number, height: number, maxEdge: number = PHOTO_MAX_EDGE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Use the compressed blob only when it exists and is strictly smaller. */
export function keepCompressed(originalBytes: number, compressedBytes: number | null | undefined): boolean {
  return typeof compressedBytes === "number" && compressedBytes > 0 && compressedBytes < originalBytes;
}

/** Formats we never re-encode (animation / vector would be lost). */
export function skipCompression(mime: string): boolean {
  return mime === "image/gif" || mime === "image/svg+xml";
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall through to <img> (it applies EXIF orientation in current browsers) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), type, quality);
    } catch {
      resolve(null);
    }
  });
}

/** Compressed photo, or the original file when compression is not worth it or fails. */
export async function compressPhoto(file: Blob): Promise<Blob> {
  if (typeof document === "undefined" || skipCompression(file.type)) return file;
  let decoded: Decoded | null = null;
  const canvas = document.createElement("canvas");
  try {
    decoded = await decode(file);
    const { width, height } = fitWithin(decoded.width, decoded.height);
    if (width === 0) return file;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, width, height);
    // Browsers that cannot encode WebP silently return PNG instead: check the type.
    let out = await toBlob(canvas, "image/webp", WEBP_QUALITY);
    if (!out || out.type !== "image/webp") out = await toBlob(canvas, "image/jpeg", JPEG_QUALITY);
    return out && keepCompressed(file.size, out.size) ? out : file;
  } catch {
    return file;
  } finally {
    decoded?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
