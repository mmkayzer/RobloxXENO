import React, { useEffect, useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryChips, openShot } from '../../components/common';
import { EmptyState, Icon, PressableScale, Thumb, Txt } from '../../components/ui';
import { getStats, searchShots } from '../../db/queries';
import { categoryInfo } from '../../lib/categories';
import { useDbQuery } from '../../state/useQuery';
import { space, useTheme } from '../../theme';

const PAGE = 30;

/** Renders an FTS snippet where matches are wrapped in [ ]. */
function Snippet({ text }: { text: string }) {
  const t = useTheme();
  const parts = text.replace(/\n+/g, ' ').split(/(\[[^\]]*\])/g);
  return (
    <Txt variant="caption" secondary numberOfLines={3}>
      {parts.map((p, i) => p.startsWith('[') && p.endsWith(']')
        ? <Txt key={i} variant="caption" style={{ color: t.accentInk, fontWeight: '700' }}>{p.slice(1, -1)}</Txt>
        : p)}
    </Txt>
  );
}

export default function Search() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    const h = setTimeout(() => { setQuery(input.trim()); setLimit(PAGE); }, 250);
    return () => clearTimeout(h);
  }, [input]);

  const { data: rows, loading } = useDbQuery((db) => (query ? searchShots(db, query, { category, limit, offset: 0 }) : Promise.resolve([])), [query, category, limit]);
  const { data: stats } = useDbQuery((db) => getStats(db));
  const results = rows ?? [];

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md }}>
        <Txt variant="largeTitle">Поиск</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.card, borderRadius: 16, paddingHorizontal: 14, borderWidth: 0.5, borderColor: t.border }}>
          <Icon name="magnifyingglass" size={18} color={t.secondary} />
          <TextInput
            value={input} onChangeText={setInput} placeholder="Текст внутри скриншотов"
            placeholderTextColor={t.secondary} autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing"
            style={{ flex: 1, color: t.text, fontSize: 17, paddingVertical: 13 }} />
        </View>
      </View>
      <CategoryChips value={category} onChange={(c) => { setCategory(c); setLimit(PAGE); }} />
      <FlatList
        data={results}
        keyExtractor={(r) => r.id}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 24, gap: space.sm, flexGrow: 1 }}
        onEndReachedThreshold={0.5}
        onEndReached={() => { if (results.length >= limit && !loading) setLimit((l) => l + PAGE); }}
        ListEmptyComponent={
          !query ? <EmptyState icon="text.magnifyingglass" title="Ищите по тексту на картинках"
              text={stats && stats.waiting > 0 ? `Распознано ${stats.analyzed} из ${stats.total}. Остальные появятся в поиске после анализа.` : 'Например: имя, номер, сумма, название магазина.'} />
            : loading ? <View />
            : <EmptyState icon="questionmark.circle" title="Ничего не найдено"
                text={stats && stats.waiting > 0 ? `Анализ ещё идёт: осталось ${stats.waiting}.` : 'Попробуйте другое слово или уберите фильтр категории.'} />}
        renderItem={({ item }) => (
          <PressableScale onPress={() => openShot(item.id)} scaleTo={0.98}
            style={{ flexDirection: 'row', gap: space.md, backgroundColor: t.card, borderRadius: 16, padding: space.sm, borderWidth: 0.5, borderColor: t.border }}>
            <Thumb uri={item.uri} width={56} ratio={0.58} />
            <View style={{ flex: 1, gap: 4, justifyContent: 'center' }}>
              <Txt variant="caption" accent>{categoryInfo(item.category).title} · {new Date(item.created_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })}</Txt>
              {item.snippet ? <Snippet text={item.snippet} /> : null}
            </View>
          </PressableScale>
        )}
      />
    </View>
  );
}
