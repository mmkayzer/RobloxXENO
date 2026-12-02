import React from 'react';
import { FlatList, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, Icon, PressableScale, Thumb, Txt } from '../../components/ui';
import { listCollections } from '../../db/queries';
import { promptNewCollection } from '../../components/common';
import { useDbQuery } from '../../state/useQuery';
import { space, useTheme } from '../../theme';

export default function Collections() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const card = (width - space.lg * 2 - space.md) / 2;
  const { data } = useDbQuery((db) => listCollections(db));

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Txt variant="largeTitle">Коллекции</Txt>
          <Txt secondary>Свои подборки скриншотов</Txt>
        </View>
        <Button title="Новая" icon="plus" kind="secondary" onPress={() => promptNewCollection()} />
      </View>
      <FlatList
        data={data ?? []}
        numColumns={2}
        keyExtractor={(c) => String(c.id)}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        ListEmptyComponent={<EmptyState icon="folder.badge.plus" title="Коллекций пока нет"
          text="Создайте коллекцию, затем выберите скриншоты на вкладке «Скриншоты» (удерживайте) и добавьте их." />}
        renderItem={({ item }) => (
          <PressableScale haptic onPress={() => router.push({ pathname: '/collection/[id]', params: { id: String(item.id) } })}>
            <View style={{ width: card, backgroundColor: t.card, borderRadius: 20, padding: space.sm, gap: space.sm, borderWidth: 0.5, borderColor: t.border }}>
              {item.cover_uri
                ? <Thumb uri={item.cover_uri} width={card - space.sm * 2} ratio={1.3} />
                : <View style={{ width: card - space.sm * 2, aspectRatio: 1.3, borderRadius: 10, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="folder" size={30} color={t.secondary} />
                  </View>}
              <View style={{ paddingHorizontal: 4, paddingBottom: 4 }}>
                <Txt variant="headline" numberOfLines={1}>{item.name}</Txt>
                <Txt variant="caption" secondary>{item.count} шт.</Txt>
              </View>
            </View>
          </PressableScale>
        )}
      />
    </View>
  );
}
