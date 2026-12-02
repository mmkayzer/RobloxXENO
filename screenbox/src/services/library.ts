import * as ML from 'expo-media-library/legacy';
import { Linking } from 'react-native';
import { allIds, deleteShots, upsertAssets, type AssetInput } from '../db/queries';
import { getDb } from './db';
import { useApp, type Access } from '../state/store';
import { startAnalysis } from './analyzer';

const PAGE = 300;

function toAccess(p: ML.PermissionResponse): Access {
  if (p.granted) return p.accessPrivileges === 'limited' ? 'limited' : 'all';
  if (p.status === 'undetermined' || p.canAskAgain) return 'undetermined';
  return 'denied';
}

export async function refreshAccess(): Promise<Access> {
  const a = toAccess(await ML.getPermissionsAsync());
  useApp.getState().setAccess(a);
  return a;
}

export async function requestAccess(): Promise<Access> {
  const a = toAccess(await ML.requestPermissionsAsync());
  useApp.getState().setAccess(a);
  if (a === 'all' || a === 'limited') void syncLibrary();
  return a;
}

export function openSystemSettings() { return Linking.openSettings(); }

/** With "limited" access iOS lets the user re-pick which photos the app can see. */
export async function changeLimitedSelection() {
  await ML.presentPermissionsPickerAsync(['photo']);
  await syncLibrary();
}

const toInput = (a: ML.Asset): AssetInput => ({
  id: a.id, filename: a.filename, uri: a.uri, width: a.width, height: a.height,
  creationTime: a.creationTime, modificationTime: a.modificationTime,
});

let syncPromise: Promise<void> | null = null;

/**
 * Reads only screenshot metadata page by page (the photos themselves are never copied),
 * stores it in SQLite, drops rows whose photos no longer exist, then starts OCR for new ones.
 */
export function syncLibrary(): Promise<void> {
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    const app = useApp.getState();
    const access = await refreshAccess();
    if (access !== 'all' && access !== 'limited') return;
    app.setSyncing(true);
    try {
      const db = await getDb();
      const seen = new Set<string>();
      let after: string | undefined;
      for (;;) {
        const page = await ML.getAssetsAsync({
          first: PAGE, after, mediaType: 'photo', mediaSubtypes: ['screenshot'],
          sortBy: [[ML.SortBy.creationTime, false]],
        });
        await upsertAssets(db, page.assets.map(toInput));
        page.assets.forEach((a) => seen.add(a.id));
        useApp.getState().bump();
        if (!page.hasNextPage) break;
        after = page.endCursor;
      }
      const gone = (await allIds(db)).filter((id) => !seen.has(id));
      await deleteShots(db, gone);
      useApp.getState().setSyncing(false);
      useApp.getState().bump();
      void startAnalysis();
    } catch (e) {
      useApp.getState().setSyncing(false, e instanceof Error ? e.message : String(e));
    }
  })().finally(() => { syncPromise = null; });
  return syncPromise;
}

/** Applies library change notifications; falls back to a full re-scan when iOS gives no incremental info. */
export function watchLibrary(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const sub = ML.addListener(async (ev) => {
    if (!ev.hasIncrementalChanges) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void syncLibrary(), 1500);
      return;
    }
    const db = await getDb();
    const inserted = [...(ev.insertedAssets ?? []), ...(ev.updatedAssets ?? [])]
      .filter((a) => a.mediaSubtypes?.includes('screenshot'));
    await upsertAssets(db, inserted.map(toInput));
    await deleteShots(db, (ev.deletedAssets ?? []).map((a) => a.id));
    useApp.getState().bump();
    if (inserted.length) void startAnalysis();
  });
  return () => { if (timer) clearTimeout(timer); sub.remove(); };
}

/**
 * Deletes photos from the user's library. The caller must already have asked the user to confirm;
 * iOS then shows its own system confirmation. Rows are removed from the database only if the deletion succeeded.
 */
export async function deleteFromLibrary(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return false;
  const ok = await ML.deleteAssetsAsync(ids);
  if (ok) {
    await deleteShots(await getDb(), ids);
    useApp.getState().bump();
  }
  return ok;
}
