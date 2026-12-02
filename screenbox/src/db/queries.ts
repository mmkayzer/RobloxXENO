import type { Collection, Db, SearchRow, ShotDetail, ShotRow, Stats } from './types';
import { buildFtsQuery } from '../lib/search';

export type AssetInput = {
  id: string; filename: string; uri: string; width: number; height: number;
  creationTime: number; modificationTime: number;
};

const SHOT_COLS = `s.id, s.filename, s.uri, s.width, s.height, s.created_at, s.is_favorite,
  s.category, s.category_manual, s.ocr_status`;

const chunk = <T,>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/* ---------- library sync ---------- */

export async function upsertAssets(db: Db, assets: AssetInput[]): Promise<void> {
  if (assets.length === 0) return;
  await db.withTransactionAsync(async () => {
    for (const a of assets) {
      await db.runAsync(
        `INSERT INTO screenshots (id, filename, uri, width, height, created_at, modified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           filename = excluded.filename, uri = excluded.uri, width = excluded.width, height = excluded.height,
           created_at = excluded.created_at,
           ocr_status = CASE WHEN screenshots.modified_at <> excluded.modified_at AND screenshots.ocr_status = 1
                             THEN 0 ELSE screenshots.ocr_status END,
           modified_at = excluded.modified_at`,
        a.id, a.filename, a.uri, a.width, a.height, Math.round(a.creationTime), Math.round(a.modificationTime),
      );
    }
  });
}

export async function allIds(db: Db): Promise<string[]> {
  return (await db.getAllAsync<{ id: string }>('SELECT id FROM screenshots')).map((r) => r.id);
}

/** Removes rows (and their OCR index) by id. Collections drop them through ON DELETE CASCADE. */
export async function deleteShots(db: Db, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.withTransactionAsync(async () => {
    for (const part of chunk(ids, 400)) {
      const ph = part.map(() => '?').join(',');
      await db.runAsync(`DELETE FROM ocr_fts WHERE id IN (${ph})`, ...part);
      await db.runAsync(`DELETE FROM screenshots WHERE id IN (${ph})`, ...part);
    }
  });
}

/* ---------- analysis queue ---------- */

export async function pendingIds(db: Db, limit: number): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM screenshots WHERE ocr_status = 0 ORDER BY created_at DESC LIMIT ?', limit);
  return rows.map((r) => r.id);
}

export async function saveAnalysis(
  db: Db, id: string,
  r: { text: string; hash: string; category: string },
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE screenshots SET ocr_status = 1, ocr_text = ?, ocr_error = NULL, phash = ?,
         category = CASE WHEN category_manual = 1 THEN category ELSE ? END
       WHERE id = ?`, r.text, r.hash, r.category, id);
    await db.runAsync('DELETE FROM ocr_fts WHERE id = ?', id);
    if (r.text.trim()) await db.runAsync('INSERT INTO ocr_fts (id, text) VALUES (?, ?)', id, r.text);
  });
}

export async function markFailed(db: Db, id: string, error: string): Promise<void> {
  await db.runAsync('UPDATE screenshots SET ocr_status = 2, ocr_error = ? WHERE id = ?', error.slice(0, 300), id);
}

export async function retryFailed(db: Db): Promise<number> {
  const r = await db.runAsync('UPDATE screenshots SET ocr_status = 0, ocr_error = NULL WHERE ocr_status = 2');
  return r.changes;
}

/** Forget every OCR result and queue everything again (used after changing the classifier). */
export async function reanalyzeAll(db: Db): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM ocr_fts');
    await db.runAsync(
      `UPDATE screenshots SET ocr_status = 0, ocr_text = NULL, ocr_error = NULL, phash = NULL,
         category = CASE WHEN category_manual = 1 THEN category ELSE NULL END`);
  });
}

/* ---------- listing ---------- */

export type ListOptions = {
  category?: string | null;
  favoritesOnly?: boolean;
  collectionId?: number | null;
  limit: number;
  offset: number;
};

export async function listShots(db: Db, o: ListOptions): Promise<ShotRow[]> {
  const where: string[] = [];
  const params: any[] = [];
  let join = '';
  if (o.collectionId != null) {
    join = 'JOIN collection_items ci ON ci.screenshot_id = s.id AND ci.collection_id = ?';
    params.push(o.collectionId);
  }
  if (o.category) { where.push('s.category = ?'); params.push(o.category); }
  if (o.favoritesOnly) where.push('s.is_favorite = 1');
  params.push(o.limit, o.offset);
  return db.getAllAsync<ShotRow>(
    `SELECT ${SHOT_COLS} FROM screenshots s ${join}
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY s.created_at DESC, s.id LIMIT ? OFFSET ?`, ...params);
}

export async function getShot(db: Db, id: string): Promise<ShotDetail | null> {
  return db.getFirstAsync<ShotDetail>(
    `SELECT ${SHOT_COLS}, s.ocr_text, s.ocr_error FROM screenshots s WHERE s.id = ?`, id);
}

export async function searchShots(
  db: Db, input: string, o: { category?: string | null; limit: number; offset: number },
): Promise<SearchRow[]> {
  const q = buildFtsQuery(input);
  if (!q) return [];
  const params: any[] = [q];
  let cat = '';
  if (o.category) { cat = 'AND s.category = ?'; params.push(o.category); }
  params.push(o.limit, o.offset);
  return db.getAllAsync<SearchRow>(
    `SELECT ${SHOT_COLS}, snippet(ocr_fts, 1, '[', ']', '…', 14) AS snippet
     FROM ocr_fts JOIN screenshots s ON s.id = ocr_fts.id
     WHERE ocr_fts MATCH ? ${cat}
     ORDER BY rank LIMIT ? OFFSET ?`, ...params);
}

/* ---------- edits ---------- */

export async function setFavorite(db: Db, id: string, fav: boolean): Promise<void> {
  await db.runAsync('UPDATE screenshots SET is_favorite = ? WHERE id = ?', fav ? 1 : 0, id);
}

export async function setCategoryManual(db: Db, id: string, category: string): Promise<void> {
  await db.runAsync('UPDATE screenshots SET category = ?, category_manual = 1 WHERE id = ?', category, id);
}

/* ---------- stats ---------- */

export async function getStats(db: Db): Promise<Stats> {
  const t = await db.getFirstAsync<{ total: number; analyzed: number; waiting: number; failed: number; favorites: number }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(ocr_status = 1), 0) AS analyzed,
            COALESCE(SUM(ocr_status = 0), 0) AS waiting,
            COALESCE(SUM(ocr_status = 2), 0) AS failed,
            COALESCE(SUM(is_favorite = 1), 0) AS favorites
     FROM screenshots`);
  const cols = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM collections');
  const cats = await db.getAllAsync<{ category: string; n: number }>(
    'SELECT category, COUNT(*) AS n FROM screenshots WHERE category IS NOT NULL GROUP BY category');
  return {
    total: t?.total ?? 0, analyzed: t?.analyzed ?? 0, waiting: t?.waiting ?? 0,
    failed: t?.failed ?? 0, favorites: t?.favorites ?? 0, collections: cols?.n ?? 0,
    byCategory: Object.fromEntries(cats.map((c) => [c.category, c.n])),
  };
}

/* ---------- collections ---------- */

export async function createCollection(db: Db, name: string): Promise<number> {
  const r = await db.runAsync('INSERT INTO collections (name, created_at) VALUES (?, ?)', name.trim(), Date.now());
  return r.lastInsertRowId;
}

export async function renameCollection(db: Db, id: number, name: string): Promise<void> {
  await db.runAsync('UPDATE collections SET name = ? WHERE id = ?', name.trim(), id);
}

export async function deleteCollection(db: Db, id: number): Promise<void> {
  await db.runAsync('DELETE FROM collections WHERE id = ?', id); // screenshots themselves stay untouched
}

export async function listCollections(db: Db): Promise<Collection[]> {
  return db.getAllAsync<Collection>(
    `SELECT c.id, c.name, c.created_at,
            (SELECT COUNT(*) FROM collection_items i WHERE i.collection_id = c.id) AS count,
            (SELECT s.uri FROM collection_items i JOIN screenshots s ON s.id = i.screenshot_id
              WHERE i.collection_id = c.id ORDER BY i.added_at DESC LIMIT 1) AS cover_uri
     FROM collections c ORDER BY c.created_at DESC`);
}

export async function getCollection(db: Db, id: number): Promise<Collection | null> {
  return (await listCollections(db)).find((c) => c.id === id) ?? null;
}

export async function addToCollection(db: Db, collectionId: number, ids: string[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const id of ids) {
      await db.runAsync(
        'INSERT OR IGNORE INTO collection_items (collection_id, screenshot_id, added_at) VALUES (?, ?, ?)',
        collectionId, id, Date.now());
    }
  });
}

export async function removeFromCollection(db: Db, collectionId: number, ids: string[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const id of ids) {
      await db.runAsync('DELETE FROM collection_items WHERE collection_id = ? AND screenshot_id = ?', collectionId, id);
    }
  });
}

export async function collectionsOfShot(db: Db, shotId: string): Promise<number[]> {
  return (await db.getAllAsync<{ collection_id: number }>(
    'SELECT collection_id FROM collection_items WHERE screenshot_id = ?', shotId)).map((r) => r.collection_id);
}

/* ---------- duplicates ---------- */

export async function duplicateInputs(db: Db) {
  return db.getAllAsync<{ id: string; hash: string; width: number; height: number; text: string }>(
    `SELECT id, phash AS hash, width, height, COALESCE(ocr_text, '') AS text
     FROM screenshots WHERE phash IS NOT NULL`);
}

export async function shotsByIds(db: Db, ids: string[]): Promise<ShotRow[]> {
  if (ids.length === 0) return [];
  const ph = ids.map(() => '?').join(',');
  return db.getAllAsync<ShotRow>(`SELECT ${SHOT_COLS} FROM screenshots s WHERE s.id IN (${ph})`, ...ids);
}

/* ---------- settings ---------- */

export async function getSetting(db: Db, key: string): Promise<string | null> {
  return (await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key))?.value ?? null;
}
export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}
