/** Image helpers: everything happens on-device in canvas; no network. */

export const OCR_MAX_SIDE = 2600;
const THUMB_SIDE = 360;

function loadImage(blob: Blob): Promise<{ img: HTMLImageElement; url: string }> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img.decode().then(() => ({ img, url }));
}

function canvasToBlob(c: HTMLCanvasElement, type: string, q: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type, q));
}

function scaled(img: HTMLImageElement, maxSide: number): HTMLCanvasElement {
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  const k = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function release(c: HTMLCanvasElement) { c.width = 0; c.height = 0; }

/** 16x16 difference hash, 256 bits as 64 hex chars (same layout as the native iOS module). */
export function differenceHash(img: CanvasImageSource): string {
  const cols = 17, rows = 16;
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, 0, 0, cols, rows);
  const d = ctx.getImageData(0, 0, cols, rows).data;
  const gray = (i: number) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const bytes = new Uint8Array(32);
  let n = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols - 1; x++) {
      if (gray(y * cols + x) > gray(y * cols + x + 1)) bytes[n >> 3] |= 1 << (7 - (n & 7));
      n++;
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export type Prepared = { full: Blob; thumb: Blob; hash: string; w: number; h: number };

/** Reads a picked photo, stores a JPEG copy capped at OCR_MAX_SIDE (screenshots are usually smaller), a thumbnail and a hash. */
export async function prepare(file: Blob): Promise<Prepared> {
  const { img, url } = await loadImage(file);
  try {
    const hash = differenceHash(img);
    const full = scaled(img, OCR_MAX_SIDE);
    const thumb = scaled(img, THUMB_SIDE);
    const out: Prepared = {
      hash, w: img.naturalWidth, h: img.naturalHeight,
      full: await canvasToBlob(full, 'image/jpeg', 0.82),
      thumb: await canvasToBlob(thumb, 'image/jpeg', 0.72),
    };
    release(full); release(thumb);
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Decodes a stored image into a canvas for OCR (caller releases it). */
export async function toCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const { img, url } = await loadImage(blob);
  try {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export { release };
