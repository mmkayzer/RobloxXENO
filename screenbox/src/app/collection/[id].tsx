import React from 'react';
import { ActionSheetIOS, Alert, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShotGrid, type GridAction } from '../../components/ShotGrid';
import { confirmDelete, openShot } from '../../components/common';
import { EmptyState, Icon, PressableScale, Txt } from '../../components/ui';
import { deleteCollection, getCollection, listShots, removeFromCollection, renameCollection, setFavorite } from '../../db/queries';
import { getDb } from '../../services/db';
import { useDbQuery } from '../../state/useQuery';
import { useApp } from '../../state/store';
import { space, useTheme } from '../../theme';

export default function CollectionScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = Number(rawId);
  const { data: col } = useDbQuery((db) => getCollection(db, id), [id]);

  const menu = () => ActionSheetIOS.showActionSheetWithOptions(
    { options: ['Переименовать', 'Удалить коллекцию', 'Отмена'], cancelButtonIndex: 2, destructiveButtonIndex: 1, title: col?.name },
    (i) => {
      if (i === 0) {
        Alert.prompt('Переименовать', undefined, [
          { text: 'Отмена', style: 'cancel' },
          { text: 'Сохранить', onPress: async (name?: string) => {
            if (!name?.trim()) return;
            await renameCollection(await getDb(), id, name); useApp.getState().bump();
          } },
        ], 'plain-text', col?.name);
      } else if (i === 1) {
        Alert.alert('Удалить коллекцию?', 'Сами скриншоты останутся в галерее и в приложении.', [
          { text: 'Отмена', style: 'cancel' },
          { text: 'Удалить', style: 'destructive', onPress: async () => {
            await deleteCollection(await getDb(), id); useApp.getState().bump(); router.back();
          } },
        ]);
      }
    });

  const actions: GridAction[] = [
    { title: 'Убрать', icon: 'minus.circle', run: async (ids, clear) => {
      await removeFromCollection(await getDb(), id, ids); useApp.getState().bump(); clear();
    } },
    { title: 'Избранное', icon: 'heart', run: async (ids, clear) => {
      const db = await getDb(); for (const s of ids) await setFavorite(db, s, true);
      useApp.getState().bump(); clear();
    } },
    { title: 'Удалить', icon: 'trash', danger: true, run: (ids, clear) => confirmDelete(ids, clear) },
  ];

  return (
    <View style={{ flex: 1, paddingTop: insets.top + 44 }}>
      <Stack.Screen options={{ headerRight: () => (
        <PressableScale onPress={menu} haptic><Icon name="ellipsis.circle" size={24} color={t.accentInk} /></PressableScale>
      ) }} />
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
        <Txt variant="largeTitle" numberOfLines={1}>{col?.name ?? ''}</Txt>
        <Txt secondary>{col ? `${col.count} шт.` : ''}</Txt>
      </View>
      <ShotGrid
        deps={[id]}
        fetch={(db, limit) => listShots(db, { collectionId: id, limit, offset: 0 })}
        onOpen={openShot}
        actions={actions}
        empty={<EmptyState icon="photo.on.rectangle" title="Коллекция пуста"
          text="Откройте вкладку «Скриншоты», удерживайте нужные снимки и выберите «В коллекцию»." />}
      />
    </View>
  );
}
