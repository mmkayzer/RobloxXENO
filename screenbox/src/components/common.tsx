import React from 'react';
import { Alert, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { Chip } from './ui';
import { CATEGORIES } from '../lib/categories';
import { useApp } from '../state/store';
import { deleteFromLibrary } from '../services/library';
import { getDb } from '../services/db';
import { createCollection } from '../db/queries';

export function CategoryChips({ value, onChange, all = true }: {
  value: string | null; onChange: (c: string | null) => void; all?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
      {all ? <Chip label="Все" active={value == null} onPress={() => onChange(null)} /> : null}
      {CATEGORIES.map((c) => (
        <Chip key={c.id} label={c.title} icon={c.symbol} active={value === c.id} onPress={() => onChange(value === c.id ? null : c.id)} />
      ))}
    </ScrollView>
  );
}

export const openShot = (id: string) => router.push({ pathname: '/viewer', params: { id } });

export function pickCollection(ids: string[]) {
  useApp.getState().setPickerIds(ids);
  router.push('/collection-picker');
}

/** Asks first; the photos are only removed from the iPhone library after this and iOS's own confirmation. */
export function confirmDelete(ids: string[], after?: () => void) {
  const n = ids.length;
  Alert.alert(
    n === 1 ? 'Удалить скриншот?' : `Удалить скриншоты: ${n}?`,
    'Они будут удалены из фотогалереи iPhone (попадут в «Недавно удалённые»). iOS попросит подтвердить ещё раз.',
    [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: async () => {
        try { if (await deleteFromLibrary(ids)) after?.(); }
        catch (e) { Alert.alert('Не удалось удалить', e instanceof Error ? e.message : String(e)); }
      } },
    ],
  );
}

export function promptNewCollection(then?: (id: number) => void) {
  Alert.prompt('Новая коллекция', 'Название', [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Создать', onPress: async (name?: string) => {
      const n = (name ?? '').trim();
      if (!n) return;
      const id = await createCollection(await getDb(), n);
      useApp.getState().bump();
      then?.(id);
    } },
  ], 'plain-text');
}
