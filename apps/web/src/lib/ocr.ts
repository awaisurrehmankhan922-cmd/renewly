/**
 * Reads the text in a document photo inside the browser, with Tesseract.
 * The photo never leaves the user's device: nothing is uploaded.
 *
 * Tesseract (≈ a few MB of engine + English language data) is loaded only
 * when someone actually scans, so it doesn't slow down the rest of the app.
 */
import { findDateCandidates, guessExpiryDate, type ISODate } from '@renewly/core';

export const SCAN_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const SCAN_MAX_BYTES = 15 * 1024 * 1024;
/** Longest side in pixels. Phone photos are often 4000px+; this keeps OCR fast without losing printed dates. */
const MAX_SIDE = 2200;

const LOAD_TIMEOUT_MS = 60_000;
const READ_TIMEOUT_MS = 60_000;

/** Rejects if the promise doesn't settle in time, so the UI can never hang on "Reading…". */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

export interface ScanOutcome {
  suggestion: { date: ISODate; raw: string; confidence: number } | null;
  candidates: { date: ISODate; raw: string; confidence: number }[];
}

async function downscale(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not prepare the image'))), 'image/png'));
}

/** Runs OCR in the browser and returns the most likely expiry date. onProgress receives 0..1. */
export async function scanInBrowser(file: File, onProgress: (p: number) => void): Promise<ScanOutcome> {
  const { createWorker } = await import('tesseract.js');
  const image = await downscale(file);
  // The engine and language data are served by this site (see scripts/copy-ocr-assets.mjs), not a CDN.
  const base = new URL(`${import.meta.env.BASE_URL}ocr`, window.location.href).href;
  let failWorker: (e: unknown) => void = () => {};
  const workerFailed = new Promise<never>((_, reject) => (failWorker = reject));
  const worker = await withTimeout(
    Promise.race([
      createWorker('eng', 1, {
        workerPath: `${base}/worker.min.js`,
        corePath: base,
        langPath: base,
        logger: (m) => {
          if (m.status === 'recognizing text') onProgress(m.progress);
        },
        errorHandler: (err) => failWorker(err),
      }),
      workerFailed,
    ]),
    LOAD_TIMEOUT_MS,
    'The scanner took too long to load',
  );
  try {
    const { data } = await withTimeout(Promise.race([worker.recognize(image), workerFailed]), READ_TIMEOUT_MS, 'Reading the photo took too long');
    const best = guessExpiryDate(data.text);
    return {
      suggestion: best ? { date: best.date, raw: best.raw, confidence: best.confidence } : null,
      candidates: findDateCandidates(data.text).map(({ date, raw, confidence }) => ({ date, raw, confidence })),
    };
  } finally {
    await worker.terminate();
  }
}
