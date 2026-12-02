import { create } from 'zustand';

export type Access = 'checking' | 'undetermined' | 'denied' | 'limited' | 'all';

type AppState = {
  access: Access;
  /** Increments whenever the database changes; screens re-query when it does. */
  dataVersion: number;
  syncing: boolean;
  lastSyncAt: number | null;
  syncError: string | null;
  analysis: { running: boolean; done: number; total: number };
  /** Screenshots chosen in a multi-select, waiting for the collection picker. */
  pickerIds: string[];

  setAccess(a: Access): void;
  bump(): void;
  setSyncing(v: boolean, error?: string | null): void;
  setAnalysis(a: Partial<AppState['analysis']>): void;
  setPickerIds(ids: string[]): void;
};

export const useApp = create<AppState>((set) => ({
  access: 'checking',
  dataVersion: 0,
  syncing: false,
  lastSyncAt: null,
  syncError: null,
  analysis: { running: false, done: 0, total: 0 },
  pickerIds: [],

  setAccess: (access) => set({ access }),
  bump: () => set((s) => ({ dataVersion: s.dataVersion + 1 })),
  setSyncing: (syncing, error = null) =>
    set((s) => ({ syncing, syncError: error, lastSyncAt: syncing ? s.lastSyncAt : error ? s.lastSyncAt : Date.now() })),
  setAnalysis: (a) => set((s) => ({ analysis: { ...s.analysis, ...a } })),
  setPickerIds: (pickerIds) => set({ pickerIds }),
}));
