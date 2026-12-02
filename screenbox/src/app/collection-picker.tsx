import React from 'react';
import { FlatList, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Icon, PressableScale, Txt } from '../components/ui';
import { promptNewCollection } from '../components/common';
import { addToCollection, collectionsOfShot, listCollections, removeFromCollection } from '../db/queries';
import { getDb } from '../services/db';
import { useDbQuery } from '../state/useQuery';
import { useApp } from '../state/store';
import { space, useTheme } from '../theme';

export default function CollectionPicker() {
  const t = useTheme();
  const ids = useApp((s) => s.pickerIds);
  const single = ids.length === 1 ? ids[0] : null;
  const { data: cols } = useDbQuery((db) => listCollections(db));
  const { data: member } = useDbQuery<number[]>(async (db) => (single ? collectionsOfShot(db, single) : []), [single], []);

  const toggle = async (collectionId: number) => {
    const db = await getDb();
    if (single && member?.includes(collectionId)) await removeFromCollection(db, collectionId, [single]);
    else await addToCollection(db, collectionId, ids);
    useApp.getState().bump();
    if (!single) router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, padding: space.lg, gap: space.md }}>
      <Txt variant="title">{single ? 'Коллекции' : `Добавить: ${ids.length}`}</Txt>
      <Button title="Новая коллекция" icon="plus" kind="secondary"
        onPress={() => promptNewCollection(async (id) => { await addToCollection(await getDb(), id, ids); useApp.getState().bump(); })} />
      <FlatList data={cols ?? []} keyExtractor={(c) => String(c.id)} contentContainerStyle={{ gap: 8 }}
        ListEmptyComponent={<Txt secondary>Пока нет коллекций — создайте первую.</Txt>}
        renderItem={({ item }) => {
          const on = !!member?.includes(item.id);
          return (
            <PressableScale haptic onPress={() => void toggle(item.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: t.card, borderRadius: 16, padding: 14 }}>
              <Icon name="folder" size={20} color={t.accentInk} />
              <Txt style={{ flex: 1 }}>{item.name}</Txt>
              <Txt secondary variant="caption">{item.count}</Txt>
              {on ? <Icon name="checkmark.circle.fill" size={22} color={t.accentInk} /> : null}
            </PressableScale>
          );
        }} />
    </View>
  );
}
