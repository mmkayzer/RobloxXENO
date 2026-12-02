export type DupItem = {
  id: string;
  hash: string; // 64 hex chars (256-bit difference hash)
  width: number;
  height: number;
  text: string;
};

export type DupGroup = { kind: 'exact' | 'similar'; ids: string[] };

export type DupOptions = {
  /** max bit distance (of 256) to treat images as identical. */
  exactBits?: number;
  /** max bit distance (of 256) for "similar" candidates. */
  similarBits?: number;
  /** callback to give the UI thread a break */
  yieldFn?: () => Promise<void>;
  onProgress?: (done: number, total: number) => void;
};

export function hexToWords(hex: string): Int32Array {
  const words = new Int32Array(8);
  for (let i = 0; i < 8; i++) words[i] = parseInt(hex.slice(i * 8, i * 8 + 8) || '0', 16) | 0;
  return words;
}

function popcount(v: number): number {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Hamming distance between two word arrays; returns early once above `limit`. */
export function hamming(a: Int32Array, b: Int32Array, limit = 256): number {
  let d = 0;
  for (let i = 0; i < 8; i++) {
    d += popcount(a[i] ^ b[i]);
    if (d > limit) return d;
  }
  return d;
}

const tokenSet = (text: string): Set<string> =>
  new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3));

export function textSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

class UnionFind {
  parent: number[];
  constructor(n: number) { this.parent = Array.from({ length: n }, (_, i) => i); }
  find(x: number): number {
    while (this.parent[x] !== x) { this.parent[x] = this.parent[this.parent[x]]; x = this.parent[x]; }
    return x;
  }
  union(a: number, b: number) { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.parent[rb] = ra; }
}

const defaultYield = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Finds identical and visually similar screenshots. Nothing is deleted here: the caller only shows groups.
 *
 * exact   – same pixel size, hash differs by <= exactBits (default 2/256).
 * similar – hash differs by <= similarBits (default 24/256) AND the recognized text agrees
 *           (Jaccard >= 0.7). Text is the guard against false positives between different chats/pages
 *           that share the same UI chrome. If either image has too little text, only very close hashes (<= 10) count.
 */
export async function findDuplicateGroups(items: DupItem[], opts: DupOptions = {}): Promise<DupGroup[]> {
  const exactBits = opts.exactBits ?? 2;
  const similarBits = opts.similarBits ?? 24;
  const yieldFn = opts.yieldFn ?? defaultYield;

  const valid = items.filter((i) => /^[0-9a-f]{64}$/i.test(i.hash));
  const words = valid.map((i) => hexToWords(i.hash));
  const tokens = valid.map((i) => tokenSet(i.text));
  const exactUF = new UnionFind(valid.length);
  const anyUF = new UnionFind(valid.length);
  const touched = new Set<number>();

  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      const d = hamming(words[i], words[j], similarBits);
      if (d > similarBits) continue;
      const sameSize = valid[i].width === valid[j].width && valid[i].height === valid[j].height;
      const sim = textSimilarity(tokens[i], tokens[j]);
      const bothHaveText = tokens[i].size >= 5 && tokens[j].size >= 5;

      if (sameSize && d <= exactBits && (!bothHaveText || sim >= 0.9)) {
        exactUF.union(i, j); anyUF.union(i, j); touched.add(i); touched.add(j);
      } else if (bothHaveText ? sim >= 0.7 : d <= 10) {
        anyUF.union(i, j); touched.add(i); touched.add(j);
      }
    }
    if (i % 150 === 0) {
      opts.onProgress?.(i, valid.length);
      await yieldFn();
    }
  }
  opts.onProgress?.(valid.length, valid.length);

  const groups = new Map<number, number[]>();
  for (const i of touched) {
    const r = anyUF.find(i);
    (groups.get(r) ?? groups.set(r, []).get(r)!).push(i);
  }
  const result: DupGroup[] = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const exactRoot = exactUF.find(members[0]);
    const allExact = members.every((m) => exactUF.find(m) === exactRoot);
    result.push({ kind: allExact ? 'exact' : 'similar', ids: members.map((m) => valid[m].id) });
  }
  return result.sort((a, b) => b.ids.length - a.ids.length);
}
