/** Minimal subset of expo-sqlite's SQLiteDatabase used by the app (lets us test the SQL under Node). */
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: any[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(sql: string, ...params: any[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: any[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export type OcrStatus = 0 | 1 | 2; // 0 waiting, 1 done, 2 failed

export type ShotRow = {
  id: string;
  filename: string;
  uri: string;
  width: number;
  height: number;
  created_at: number;
  is_favorite: number;
  category: string | null;
  category_manual: number;
  ocr_status: OcrStatus;
};

export type ShotDetail = ShotRow & { ocr_text: string | null; ocr_error: string | null };

export type SearchRow = ShotRow & { snippet: string | null };

export type Collection = { id: number; name: string; created_at: number; count: number; cover_uri: string | null };

export type Stats = {
  total: number;
  analyzed: number;
  waiting: number;
  failed: number;
  favorites: number;
  collections: number;
  byCategory: Record<string, number>;
};
