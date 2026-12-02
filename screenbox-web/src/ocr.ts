import { toCanvas, release } from './imaging';

declare const Tesseract: any; // loaded from vendor/tesseract.min.js (local file, no CDN)

let workerP: Promise<any> | null = null;

const abs = (p: string) => new URL(p, document.baseURI).href;

/** One lazily created Tesseract worker (Russian + English, LSTM), all model files served from this app. */
function getWorker(): Promise<any> {
  if (!workerP) {
    const p: Promise<any> = Tesseract.createWorker(['rus', 'eng'], 1, {
      workerPath: abs('vendor/worker.min.js'),
      corePath: abs('vendor/core'),
      langPath: abs('vendor/lang'),
      cacheMethod: 'none', // the service worker already keeps the model files offline
      gzip: true,
    }).catch((e: unknown) => { workerP = null; throw e; });
    workerP = p;
  }
  return workerP!;
}

export async function recognize(blob: Blob): Promise<string> {
  const worker = await getWorker();
  const canvas = await toCanvas(blob);
  try {
    const { data } = await worker.recognize(canvas);
    return String(data.text ?? '').replace(/[ \t]+\n/g, '\n').trim();
  } finally {
    release(canvas);
  }
}

export async function disposeOcr() {
  if (!workerP) return;
  try { (await workerP).terminate(); } catch { /* ignore */ }
  workerP = null;
}
