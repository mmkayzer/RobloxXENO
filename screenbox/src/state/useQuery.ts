import { useEffect, useState } from 'react';
import type { Db } from '../db/types';
import { getDb } from '../services/db';
import { useApp } from './store';

/** Runs a database read and re-runs it whenever the data changes (sync, analysis, edits). */
export function useDbQuery<T>(fn: (db: Db) => Promise<T>, deps: unknown[] = [], initial?: T) {
  const version = useApp((s) => s.dataVersion);
  const [data, setData] = useState<T | undefined>(initial);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = await getDb();
        const r = await fn(db);
        if (!cancelled) { setData(r); setLoading(false); }
      } catch {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  return { data, loading };
}
