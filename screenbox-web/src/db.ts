import type { CategoryId } from '../../screenbox/src/lib/categories';

export type Shot = {
  id: string;
  name: string;
  w: number;
  h: number;
  created: number;
  added: number;
  fav: boolean;
  cat: CategoryId | null;
  catManual: boolean;
  /** 0 waiting for OCR, 1 done, 2 failed */
  status: 0 | 1 | 2;
  text: string;
  hash: string;
  err?: string;
  cols: number[];
};
export type Col = { id: number; name: string; created: number };
export type Blobs = { id: string; thumb: Blob; full: Blob };

const NAME = 'screenbox-web';
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('shots', { keyPath: 'id' });
        db.createObjectStore('blobs', { keyPath: 'id' });
        db.createObjectStore('cols', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getAll = <T>(store: 'shots' | 'cols') => run<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
export const put = (store: 'shots' | 'blobs' | 'cols', v: unknown) => run<IDBValidKey>(store, 'readwrite', (s) => s.put(v));
export const del = (store: 'shots' | 'blobs' | 'cols', k: IDBValidKey) => run<undefined>(store, 'readwrite', (s) => s.delete(k));
export const getBlobs = (id: string) => run<Blobs | undefined>('blobs', 'readonly', (s) => s.get(id) as IDBRequest<Blobs | undefined>);

export async function clearAll(): Promise<void> {
  for (const s of ['shots', 'blobs', 'cols'] as const) await run(s, 'readwrite', (st) => st.clear());
}
