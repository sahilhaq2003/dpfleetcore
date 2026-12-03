/**
 * Shrinks photos/scans in the browser before they are uploaded, so uploads finish faster and
 * documents open quickly afterwards. A phone photo (3–8 MB, 4000px+) becomes a ~300–700 KB JPEG
 * that is still sharp enough to read a ticket or a receipt.
 *
 * - Only JPEG / PNG / WebP images are touched; PDFs and anything else go up unchanged.
 * - Small images (under SKIP_BELOW_BYTES) are left alone.
 * - The optimized copy is used only if it is actually smaller; any failure → the original file.
 */

/** Longest side after resizing (px) — keeps small print on tickets readable. */
export const MAX_DIMENSION = 2000;
/** JPEG quality for the optimized copy. */
export const JPEG_QUALITY = 0.82;
/** Images already this small are uploaded as-is. */
export const SKIP_BELOW_BYTES = 300 * 1024;

const OPTIMIZABLE = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function shouldOptimize(file: { type: string; size: number }): boolean {
  return OPTIMIZABLE.has(file.type) && file.size >= SKIP_BELOW_BYTES;
}

/** Size that fits inside max×max, keeping the aspect ratio and never enlarging. */
export function fitWithin(width: number, height: number, max = MAX_DIMENSION): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** "ticket.PNG" → "ticket.jpg". */
export function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, '');
  return `${base || 'document'}.jpg`;
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    // 'from-image' applies the camera's EXIF rotation, so phone photos are not sideways.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/** Returns a smaller JPEG copy of an image, or the original file when that is not possible/useful. */
export async function optimizeUpload(file: File): Promise<File> {
  if (typeof document === 'undefined' || !shouldOptimize(file)) return file;
  try {
    const image = await decode(file);
    try {
      const { width, height } = fitWithin(image.width, image.height);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      // White under transparent PNG areas (JPEG has no transparency).
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image.source, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified });
    } finally {
      image.close();
    }
  } catch {
    return file; // unreadable/unsupported image (e.g. some HEIC-as-JPEG) → upload the original
  }
}
