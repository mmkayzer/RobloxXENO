import type { Db } from './types';

const SCHEMA_VERSION = 1;

export async function migrate(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= SCHEMA_VERSION) return;

  if (current < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS screenshots (
        id              TEXT PRIMARY KEY NOT NULL,
        filename        TEXT NOT NULL DEFAULT '',
        uri             TEXT NOT NULL,
        width           INTEGER NOT NULL DEFAULT 0,
        height          INTEGER NOT NULL DEFAULT 0,
        created_at      INTEGER NOT NULL DEFAULT 0,
        modified_at     INTEGER NOT NULL DEFAULT 0,
        is_favorite     INTEGER NOT NULL DEFAULT 0,
        category        TEXT,
        category_manual INTEGER NOT NULL DEFAULT 0,
        ocr_status      INTEGER NOT NULL DEFAULT 0,
        ocr_text        TEXT,
        ocr_error       TEXT,
        phash           TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_shots_created  ON screenshots(created_at DESC, id);
      CREATE INDEX IF NOT EXISTS idx_shots_category ON screenshots(category, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_shots_status   ON screenshots(ocr_status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_shots_fav      ON screenshots(is_favorite, created_at DESC);

      CREATE VIRTUAL TABLE IF NOT EXISTS ocr_fts USING fts5(
        id UNINDEXED,
        text,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TABLE IF NOT EXISTS collections (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS collection_items (
        collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        screenshot_id TEXT    NOT NULL REFERENCES screenshots(id) ON DELETE CASCADE,
        added_at      INTEGER NOT NULL,
        PRIMARY KEY (collection_id, screenshot_id)
      );
      CREATE INDEX IF NOT EXISTS idx_items_shot ON collection_items(screenshot_id);

      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    `);
  }
  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
}
