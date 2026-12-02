import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { SFSymbol } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Db, ShotRow } from '../db/types';
import { useDbQuery } from '../state/useQuery';
import { Icon, PressableScale, Thumb, Txt } from './ui';
import { space, useTheme } from '../theme';

const PAGE = 60;
const GAP = 3;

export type GridAction = {
  title: string; icon: SFSymbol; danger?: boolean;
  run: (ids: string[], clear: () => void) => void | Promise<void>;
};

/**
 * Paginated 3-column grid. Rows are read from SQLite page by page ("load more" at the end),
 * images are decoded lazily by expo-image, long-press starts multi-select.
 */
export function ShotGrid({ fetch, deps, onOpen, header, empty, actions, bottomInset = 0 }: {
  fetch: (db: Db, limit: number) => Promise<ShotRow[]>;
  deps: unknown[];
  onOpen: (id: string) => void;
  header?: React.ReactElement;
  empty?: React.ReactElement;
  actions?: GridAction[];
  bottomInset?: number;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cell = Math.floor((width - GAP * 2) / 3);
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const depKey = JSON.stringify(deps);

  useEffect(() => { setLimit(PAGE); setSelected(new Set()); }, [depKey]);
  const { data, loading } = useDbQuery((db) => fetch(db, limit), [depKey, limit]);
  const items = data ?? [];
  const hasMore = items.length >= limit;
  const selecting = selected.size > 0;

  const toggle = useCallback((id: string) => {
    setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }, []);
  const clear = useCallback(() => setSelected(new Set()), []);

  const cells = useMemo(() => items, [items]);

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={cells}
        keyExtractor={(i) => i.id}
        numColumns={3}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: bottomInset + (selecting ? 90 : 16) }}
        ListHeaderComponent={header}
        ListEmptyComponent={loading ? undefined : empty}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (hasMore && !loading) setLimit((l) => l + PAGE); }}
        initialNumToRender={18}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        renderItem={({ item }) => (
          <PressableScale
            scaleTo={0.97}
            onPress={() => (selecting ? toggle(item.id) : onOpen(item.id))}
            onLongPress={() => toggle(item.id)}
          >
            <Thumb uri={item.uri} width={cell} ratio={0.58} style={{ borderRadius: 0 }}
              selected={selected.has(item.id)} favorite={!!item.is_favorite} />
          </PressableScale>
        )}
      />
      {selecting && actions ? (
        <BlurView intensity={70} tint={t.dark ? 'dark' : 'light'}
          style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) + bottomInset - (bottomInset ? insets.bottom : 0), borderColor: t.border }]}>
          <Txt variant="caption" secondary style={{ position: 'absolute', top: 6, alignSelf: 'center' }}>
            Выбрано: {selected.size}
          </Txt>
          <View style={styles.barRow}>
            {actions.map((a) => (
              <PressableScale key={a.title} haptic style={styles.action}
                onPress={() => a.run([...selected], clear)}>
                <Icon name={a.icon} size={22} color={a.danger ? t.danger : t.accentInk} />
                <Txt variant="caption" style={{ color: a.danger ? t.danger : t.text }}>{a.title}</Txt>
              </PressableScale>
            ))}
            <PressableScale haptic style={styles.action} onPress={clear}>
              <Icon name="xmark" size={22} color={t.secondary} />
              <Txt variant="caption" secondary>Отмена</Txt>
            </PressableScale>
          </View>
        </BlurView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 22, borderTopWidth: StyleSheet.hairlineWidth },
  barRow: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: space.lg },
  action: { alignItems: 'center', gap: 4, minWidth: 64 },
});
