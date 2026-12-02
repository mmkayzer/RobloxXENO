import * as SQLite from 'expo-sqlite';
import { migrate } from '../db/schema';
import type { Db } from '../db/types';

let ready: Promise<Db> | null = null;

/** Single app-wide database (local file in the app sandbox, no network). */
export function getDb(): Promise<Db> {
  if (!ready) {
    ready = (async () => {
      const db = await SQLite.openDatabaseAsync('screenbox.db');
      await migrate(db as unknown as Db);
      return db as unknown as Db;
    })();
  }
  return ready;
}
