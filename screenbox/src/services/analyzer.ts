import { AppState } from 'react-native';
import { analyzeAsset, isVisionAvailable } from '../../modules/screenbox-vision/src';
import { classify } from '../lib/classifier';
import { markFailed, pendingIds, saveAnalysis, getStats } from '../db/queries';
import { getDb } from './db';
import { useApp } from '../state/store';

export const ocrAvailable = isVisionAvailable;

const WORKERS = 2;       // matches the native queue; keeps iPhone 13 responsive
const BATCH = 60;

let running = false;

/** Runs OCR + classification for every waiting screenshot, a few at a time, without blocking the UI. */
export async function startAnalysis(): Promise<void> {
  if (running || !isVisionAvailable) return;
  running = true;
  const app = useApp.getState();
  try {
    const db = await getDb();
    const stats0 = await getStats(db);
    app.setAnalysis({ running: true, done: 0, total: stats0.waiting });
    let done = 0;
    let sinceBump = 0;

    for (;;) {
      if (AppState.currentState !== 'active') break; // iOS suspends background work; resume on foreground
      const ids = await pendingIds(db, BATCH);
      if (ids.length === 0) break;
      const queue = [...ids];

      const worker = async () => {
        for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
          if (AppState.currentState !== 'active') return;
          try {
            const r = await analyzeAsset(id);
            const c = classify(r.text);
            await saveAnalysis(db, id, { text: r.text, hash: r.hash, category: c.category });
          } catch (e) {
            await markFailed(db, id, e instanceof Error ? e.message : String(e));
          }
          done++;
          sinceBump++;
          useApp.getState().setAnalysis({ done });
          if (sinceBump >= 8) { sinceBump = 0; useApp.getState().bump(); }
        }
      };
      await Promise.all(Array.from({ length: WORKERS }, worker));
    }
  } finally {
    running = false;
    useApp.getState().setAnalysis({ running: false });
    useApp.getState().bump();
  }
}

/** Resume automatically when the app comes back to the foreground. */
export function watchAppState(): () => void {
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void startAnalysis(); });
  return () => sub.remove();
}
