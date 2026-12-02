import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { Db } from '../db/types.ts';
import { migrate } from '../db/schema.ts';
import * as q from '../db/queries.ts';

function makeDb(): Db {
  const sql = new DatabaseSync(':memory:');
  const norm = (p: any[]) => p.map((x) => (x === undefined ? null : x));
  return {
    async execAsync(s) { sql.exec(s); },
    async runAsync(s, ...p) { const r = sql.prepare(s).run(...norm(p)); return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) }; },
    async getAllAsync(s, ...p) { return sql.prepare(s).all(...norm(p)) as any; },
    async getFirstAsync(s, ...p) { return (sql.prepare(s).get(...norm(p)) as any) ?? null; },
    async withTransactionAsync(f) { sql.exec('BEGIN'); try { await f(); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } },
  };
}
const asset = (id: string, t: number, mod = t) => ({ id, filename: `IMG_${id}.PNG`, uri: `ph://${id}`, width: 1170, height: 2532, creationTime: t, modificationTime: mod });

test('migrate is idempotent', async () => {
  const db = makeDb();
  await migrate(db); await migrate(db);
  assert.equal((await q.getStats(db)).total, 0);
});

test('sync, analyze, search (RU/EN, prefix), pagination', async () => {
  const db = makeDb(); await migrate(db);
  await q.upsertAssets(db, [asset('a', 3), asset('b', 2), asset('c', 1)]);
  assert.deepEqual(await q.pendingIds(db, 10), ['a', 'b', 'c']);
  await q.saveAnalysis(db, 'a', { text: 'Паспорт гражданина\nСерия AA 1234567', hash: 'f'.repeat(64), category: 'documents' });
  await q.saveAnalysis(db, 'b', { text: 'Add to cart — Wireless Headphones', hash: '0'.repeat(64), category: 'shopping' });
  await q.markFailed(db, 'c', 'iCloud only');

  let r = await q.searchShots(db, 'паспор', { limit: 10, offset: 0 });
  assert.deepEqual(r.map((x) => x.id), ['a']);
  assert.match(r[0].snippet ?? '', /\[.*\]/);
  r = await q.searchShots(db, 'HEADPHONE cart', { limit: 10, offset: 0 });
  assert.deepEqual(r.map((x) => x.id), ['b']);
  assert.deepEqual(await q.searchShots(db, 'паспорт', { category: 'shopping', limit: 10, offset: 0 }), []);
  assert.deepEqual(await q.searchShots(db, '"; DROP TABLE screenshots; --', { limit: 5, offset: 0 }), []);

  const s = await q.getStats(db);
  assert.deepEqual([s.total, s.analyzed, s.waiting, s.failed], [3, 2, 0, 1]);
  assert.deepEqual(s.byCategory, { documents: 1, shopping: 1 });

  const page1 = await q.listShots(db, { limit: 2, offset: 0 });
  const page2 = await q.listShots(db, { limit: 2, offset: 2 });
  assert.deepEqual([...page1, ...page2].map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(await q.retryFailed(db), 1);
  assert.deepEqual(await q.pendingIds(db, 10), ['c']);
});

test('manual category survives re-analysis; modified asset is re-queued', async () => {
  const db = makeDb(); await migrate(db);
  await q.upsertAssets(db, [asset('a', 1)]);
  await q.saveAnalysis(db, 'a', { text: 'x', hash: '1'.repeat(64), category: 'other' });
  await q.setCategoryManual(db, 'a', 'ideas');
  await q.saveAnalysis(db, 'a', { text: 'y', hash: '1'.repeat(64), category: 'finance' });
  assert.equal((await q.getShot(db, 'a'))!.category, 'ideas');
  await q.upsertAssets(db, [asset('a', 1, 999)]); // edited in Photos
  assert.equal((await q.getShot(db, 'a'))!.ocr_status, 0);
  await q.upsertAssets(db, [asset('a', 1, 999)]); // unchanged
  assert.equal((await q.getShot(db, 'a'))!.ocr_status, 0);
});

test('collections, favorites, deletion cleanup', async () => {
  const db = makeDb(); await migrate(db);
  await q.upsertAssets(db, [asset('a', 2), asset('b', 1)]);
  await q.saveAnalysis(db, 'a', { text: 'hello world', hash: 'a'.repeat(64), category: 'other' });
  const id = await q.createCollection(db, ' Работа ');
  await q.addToCollection(db, id, ['a', 'b', 'a']);
  assert.equal((await q.listCollections(db))[0].count, 2);
  assert.equal((await q.listCollections(db))[0].name, 'Работа');
  assert.deepEqual((await q.listShots(db, { collectionId: id, limit: 10, offset: 0 })).map((x) => x.id), ['a', 'b']);
  await q.removeFromCollection(db, id, ['b']);
  await q.setFavorite(db, 'a', true);
  assert.equal((await q.getStats(db)).favorites, 1);
  assert.deepEqual((await q.listShots(db, { favoritesOnly: true, limit: 5, offset: 0 })).map((x) => x.id), ['a']);

  await q.deleteShots(db, ['a']);                 // photo removed from the library
  assert.equal((await q.listCollections(db))[0].count, 0);          // cascade
  assert.deepEqual(await q.searchShots(db, 'hello', { limit: 5, offset: 0 }), []); // index cleaned
  await q.deleteCollection(db, id);
  assert.equal((await q.getStats(db)).total, 1);  // deleting a collection never deletes screenshots
});
