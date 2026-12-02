import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShotGrid, type GridAction } from '../../components/ShotGrid';
import { CategoryChips, confirmDelete, openShot, pickCollection } from '../../components/common';
import { EmptyState, Txt } from '../../components/ui';
import { getStats, listShots, setFavorite } from '../../db/queries';
import { categoryInfo } from '../../lib/categories';
import { getDb } from '../../services/db';
import { useDbQuery } from '../../state/useQuery';
import { useApp } from '../../state/store';
import { space } from '../../theme';

export default function Screenshots() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ category?: string }>();
  const [category, setCategory] = useState<string | null>(params.category ?? null);
  useEffect(() => { setCategory(params.category ?? null); }, [params.category]);
  const access = useApp((s) => s.access);
  const { data: stats } = useDbQuery((db) => getStats(db));

  const actions: GridAction[] = [
    { title: 'В коллекцию', icon: 'folder.badge.plus', run: (ids, clear) => { pickCollection(ids); clear(); } },
    { title: 'Избранное', icon: 'heart', run: async (ids, clear) => {
      const db = await getDb();
      for (const id of ids) await setFavorite(db, id, true);
      useApp.getState().bump(); clear();
    } },
    { title: 'Удалить', icon: 'trash', danger: true, run: (ids, clear) => confirmDelete(ids, clear) },
  ];

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
        <Txt variant="largeTitle">Скриншоты</Txt>
        <Txt secondary>{category ? `${categoryInfo(category).title}: ${stats?.byCategory[category] ?? 0}` : `Всего: ${stats?.total ?? 0}`} · удерживайте, чтобы выбрать</Txt>
      </View>
      <CategoryChips value={category} onChange={setCategory} />
      <ShotGrid
        deps={[category]}
        fetch={(db, limit) => listShots(db, { category, limit, offset: 0 })}
        onOpen={openShot}
        actions={actions}
        empty={
          <EmptyState icon="photo.on.rectangle"
            title={access === 'all' || access === 'limited' ? 'Здесь пока пусто' : 'Нет доступа к фото'}
            text={category ? 'В этой категории нет скриншотов. Новые снимки сортируются после распознавания.' : 'Разрешите доступ к фото на вкладке «Главная».'} />
        }
      />
    </View>
  );
}
