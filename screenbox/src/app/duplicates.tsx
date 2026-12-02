import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Banner, Button, Card, EmptyState, PressableScale, ProgressBar, Thumb, Txt } from '../components/ui';
import { confirmDelete, openShot } from '../components/common';
import { duplicateInputs, getStats, shotsByIds } from '../db/queries';
import type { ShotRow } from '../db/types';
import { findDuplicateGroups, type DupGroup } from '../lib/duplicates';
import { getDb } from '../services/db';
import { useDbQuery } from '../state/useQuery';
import { space } from '../theme';

type ViewGroup = DupGroup & { shots: ShotRow[] };

export default function Duplicates() {
  const { data: stats } = useDbQuery((db) => getStats(db));
  const [groups, setGroups] = useState<ViewGroup[] | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const run = async () => {
    setProgress(0); setSelected(new Set());
    const db = await getDb();
    const items = await duplicateInputs(db);
    const found = await findDuplicateGroups(items, { onProgress: (d, n) => setProgress(n ? d / n : 1) });
    const rows = await shotsByIds(db, found.flatMap((g) => g.ids));
    const byId = new Map(rows.map((r) => [r.id, r]));
    setGroups(found.map((g) => ({
      ...g,
      shots: g.ids.map((i) => byId.get(i)).filter((x): x is ShotRow => !!x).sort((a, b) => a.created_at - b.created_at),
    })));
    setProgress(null);
  };

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selectCopies = (g: ViewGroup) => setSelected((s) => { const n = new Set(s); g.shots.slice(1).forEach((x) => n.add(x.id)); return n; });

  const removeDeleted = () => {
    setGroups((gs) => gs && gs.map((g) => ({ ...g, shots: g.shots.filter((x) => !selected.has(x.id)) })).filter((g) => g.shots.length > 1));
    setSelected(new Set());
  };

  const waiting = stats?.waiting ?? 0;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 40 }}>
      <Txt secondary>
        Ищем одинаковые и очень похожие скриншоты по картинке и распознанному тексту. Ничего не удаляется без вашего подтверждения.
      </Txt>
      {waiting > 0 ? <Banner icon="hourglass" title={`Ещё не проанализировано: ${waiting}`} text="Дубликаты ищутся среди уже обработанных скриншотов. Дождитесь окончания анализа для полного результата." /> : null}
      <Button title={groups ? 'Искать заново' : 'Найти дубликаты'} icon="magnifyingglass" onPress={() => void run()} loading={progress !== null} />
      {progress !== null ? <ProgressBar value={progress} /> : null}

      {groups && groups.length === 0 ? <EmptyState icon="checkmark.seal" title="Дубликатов не найдено" /> : null}

      {groups?.map((g, gi) => (
        <Card key={g.ids.join('|')} index={gi} style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt variant="headline">{g.kind === 'exact' ? 'Одинаковые' : 'Похожие'} · {g.shots.length}</Txt>
            <PressableScale haptic onPress={() => selectCopies(g)}><Txt variant="caption" accent>Выбрать копии</Txt></PressableScale>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {g.shots.map((s, i) => (
              <View key={s.id} style={{ gap: 4 }}>
                <PressableScale onPress={() => toggle(s.id)} onLongPress={() => openShot(s.id)}>
                  <Thumb uri={s.uri} width={104} ratio={0.5} selected={selected.has(s.id)} favorite={!!s.is_favorite} />
                </PressableScale>
                <Txt variant="caption" secondary style={{ textAlign: 'center' }}>
                  {i === 0 ? 'самый ранний' : new Date(s.created_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                </Txt>
              </View>
            ))}
          </ScrollView>
        </Card>
      ))}

      {selected.size > 0 ? (
        <Button kind="danger" icon="trash" title={`Удалить выбранные (${selected.size})`}
          onPress={() => confirmDelete([...selected], removeDeleted)} />
      ) : groups && groups.length > 0 ? (
        <Txt variant="caption" secondary style={{ textAlign: 'center' }}>Нажмите на снимок, чтобы выбрать. Удерживайте, чтобы открыть.</Txt>
      ) : null}
    </ScrollView>
  );
}
