import React from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Icon, PressableScale, Txt } from '../../components/ui';
import { getStats, reanalyzeAll, retryFailed } from '../../db/queries';
import { ocrAvailable, startAnalysis } from '../../services/analyzer';
import { getDb } from '../../services/db';
import { changeLimitedSelection, openSystemSettings, requestAccess, syncLibrary } from '../../services/library';
import { useDbQuery } from '../../state/useQuery';
import { useApp } from '../../state/store';
import { space, useTheme } from '../../theme';

const ACCESS_LABEL = {
  checking: 'Проверяю…', undetermined: 'Не запрошен', denied: 'Запрещён',
  limited: 'Ограниченный (выбранные фото)', all: 'Полный',
} as const;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Txt secondary>{label}</Txt>
      <Txt style={{ fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' }}>{value}</Txt>
    </View>
  );
}

export default function Settings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const access = useApp((s) => s.access);
  const syncing = useApp((s) => s.syncing);
  const syncError = useApp((s) => s.syncError);
  const lastSyncAt = useApp((s) => s.lastSyncAt);
  const analysis = useApp((s) => s.analysis);
  const { data: stats } = useDbQuery((db) => getStats(db));

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: 40, gap: space.md }}>
      <Txt variant="largeTitle">Настройки</Txt>

      <Card style={{ gap: space.md }}>
        <Txt variant="headline">Доступ к фото</Txt>
        <Row label="Статус" value={ACCESS_LABEL[access]} />
        {access === 'undetermined' ? <Button title="Разрешить доступ" icon="lock.open" onPress={() => void requestAccess()} /> : null}
        {access === 'denied' ? <Button title="Открыть настройки iPhone" icon="gearshape" onPress={() => void openSystemSettings()} /> : null}
        {access === 'limited' ? <Button title="Изменить выбор фото" kind="secondary" icon="photo.badge.plus" onPress={() => void changeLimitedSelection()} /> : null}
        {access === 'limited' || access === 'all' ? (
          <>
            <Button title={syncing ? 'Обновляю…' : 'Обновить библиотеку'} kind="secondary" icon="arrow.clockwise" loading={syncing} onPress={() => void syncLibrary()} />
            <Txt variant="caption" secondary>
              {syncError ? `Ошибка: ${syncError}` : lastSyncAt ? `Обновлено ${new Date(lastSyncAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : 'ScreenBox читает только метаданные скриншотов, сами фото не копируются.'}
            </Txt>
          </>
        ) : null}
      </Card>

      <Card style={{ gap: space.md }}>
        <Txt variant="headline">Распознавание текста</Txt>
        <Row label="Модуль Apple Vision" value={ocrAvailable ? 'Подключён' : 'Недоступен в этой сборке'} />
        <Row label="Распознано" value={`${stats?.analyzed ?? 0} из ${stats?.total ?? 0}`} />
        <Row label="В очереди" value={String(stats?.waiting ?? 0)} />
        <Row label="С ошибкой" value={String(stats?.failed ?? 0)} />
        {analysis.running ? <Txt variant="caption" secondary>Идёт анализ: {analysis.done} из {analysis.total}</Txt> : null}
        {ocrAvailable ? (
          <>
            {(stats?.waiting ?? 0) > 0 && !analysis.running ? <Button title="Продолжить анализ" icon="play.fill" onPress={() => void startAnalysis()} /> : null}
            {(stats?.failed ?? 0) > 0 ? <Button title="Повторить неудачные" kind="secondary" icon="arrow.counterclockwise" onPress={async () => { await retryFailed(await getDb()); useApp.getState().bump(); void startAnalysis(); }} /> : null}
            <Button title="Распознать всё заново" kind="secondary" icon="arrow.triangle.2.circlepath"
              onPress={() => Alert.alert('Распознать заново?', 'Результаты OCR будут очищены и посчитаны снова. Ручные категории, избранное и коллекции сохранятся.', [
                { text: 'Отмена', style: 'cancel' },
                { text: 'Начать', onPress: async () => { await reanalyzeAll(await getDb()); useApp.getState().bump(); void startAnalysis(); } },
              ])} />
          </>
        ) : null}
      </Card>

      <Card style={{ gap: space.md }}>
        <Txt variant="headline">Библиотека</Txt>
        <PressableScale haptic onPress={() => router.push('/duplicates')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="square.on.square" size={20} color={t.accentInk} />
          <Txt style={{ flex: 1 }}>Поиск дубликатов</Txt>
          <Icon name="chevron.right" size={14} color={t.secondary} />
        </PressableScale>
      </Card>

      <Card style={{ gap: 6 }}>
        <Txt variant="headline">Конфиденциальность</Txt>
        <Txt secondary>Все данные хранятся только на этом iPhone: база SQLite в песочнице приложения. Нет аккаунтов, серверов и сети. Фото удаляются только после вашего подтверждения.</Txt>
      </Card>
    </ScrollView>
  );
}
