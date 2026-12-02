import React from 'react';
import { FlatList, Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner, Button, Card, Icon, PressableScale, ProgressBar, SectionTitle, Thumb, Txt } from '../../components/ui';
import { openShot } from '../../components/common';
import { CATEGORIES } from '../../lib/categories';
import { getStats, listShots } from '../../db/queries';
import { useDbQuery } from '../../state/useQuery';
import { useApp } from '../../state/store';
import { ocrAvailable, startAnalysis } from '../../services/analyzer';
import { requestAccess, syncLibrary } from '../../services/library';
import { space, useTheme } from '../../theme';

function Tile({ label, value, icon, index }: { label: string; value: number; icon: any; index: number }) {
  const t = useTheme();
  return (
    <Card index={index} style={{ flex: 1, gap: 6 }}>
      <Icon name={icon} size={20} color={t.accentInk} />
      <Txt variant="largeTitle" style={{ fontVariant: ['tabular-nums'] }}>{value}</Txt>
      <Txt variant="caption" secondary>{label}</Txt>
    </Card>
  );
}

export default function Home() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const access = useApp((s) => s.access);
  const analysis = useApp((s) => s.analysis);
  const syncing = useApp((s) => s.syncing);
  const { data: stats } = useDbQuery((db) => getStats(db));
  const { data: recent } = useDbQuery((db) => listShots(db, { limit: 12, offset: 0 }));
  const { data: favs } = useDbQuery((db) => listShots(db, { favoritesOnly: true, limit: 12, offset: 0 }));

  const noAccess = access === 'undetermined' || access === 'denied';
  const categoriesUsed = CATEGORIES.filter((c) => (stats?.byCategory[c.id] ?? 0) > 0).length;
  const total = stats?.total ?? 0;
  const analyzedShare = total ? (stats!.analyzed / total) : 0;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: 32, gap: space.md }}>
      <View style={{ marginBottom: space.sm }}>
        <Txt variant="largeTitle">ScreenBox</Txt>
        <Txt secondary>{syncing ? 'Обновляю список скриншотов…' : 'Ваши скриншоты, разобранные по темам'}</Txt>
      </View>

      {noAccess ? (
        <Banner icon="photo.badge.exclamationmark" title="Нужен доступ к фото"
          text={access === 'denied'
            ? 'Доступ запрещён. Разрешите его в настройках iPhone, чтобы ScreenBox мог найти ваши скриншоты.'
            : 'ScreenBox читает только скриншоты из галереи. Фото не копируются и никуда не отправляются.'}>
          {access === 'denied'
            ? <Button title="Открыть настройки" icon="gearshape" onPress={() => Linking.openSettings()} />
            : <Button title="Разрешить доступ" icon="lock.open" onPress={() => void requestAccess()} />}
        </Banner>
      ) : null}

      {access === 'limited' ? (
        <Banner icon="exclamationmark.circle" title="Ограниченный доступ"
          text="Приложение видит только выбранные вами фото. Расширить выбор можно в Настройках." />
      ) : null}

      {!ocrAvailable ? (
        <Banner icon="text.viewfinder" title="Распознавание текста недоступно"
          text="Эта сборка не содержит нативный модуль ScreenBox Vision (например, открыто в Expo Go). Установите development-сборку по инструкции в README — тогда начнётся OCR и сортировка." />
      ) : null}

      {ocrAvailable && (analysis.running || (stats?.waiting ?? 0) > 0) && !noAccess ? (
        <Card style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt variant="headline">{analysis.running ? 'Анализирую скриншоты' : 'Анализ приостановлен'}</Txt>
            <Txt secondary style={{ fontVariant: ['tabular-nums'] }}>
              осталось {stats?.waiting ?? 0}
            </Txt>
          </View>
          <ProgressBar value={analysis.total ? analysis.done / analysis.total : analyzedShare} />
          {!analysis.running ? <Button title="Продолжить" kind="secondary" icon="play.fill" onPress={() => void startAnalysis()} /> : null}
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Tile index={0} label="Скриншотов" value={total} icon="photo.on.rectangle" />
        <Tile index={1} label="Категорий" value={categoriesUsed} icon="square.grid.2x2" />
      </View>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Tile index={2} label="В избранном" value={stats?.favorites ?? 0} icon="heart" />
        <Tile index={3} label="Коллекций" value={stats?.collections ?? 0} icon="folder" />
      </View>

      {total === 0 && !noAccess && !syncing ? (
        <Card style={{ alignItems: 'center', gap: space.sm }}>
          <Txt variant="headline">Скриншотов пока нет</Txt>
          <Txt secondary style={{ textAlign: 'center' }}>Сделайте скриншот или обновите библиотеку.</Txt>
          <Button title="Обновить" kind="secondary" icon="arrow.clockwise" onPress={() => void syncLibrary()} />
        </Card>
      ) : null}

      {total > 0 ? (
        <>
          <SectionTitle title="Статистика библиотеки" />
          <Card style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt>Распознано</Txt>
              <Txt style={{ fontVariant: ['tabular-nums'] }}>{stats!.analyzed} из {total}</Txt>
            </View>
            <ProgressBar value={analyzedShare} />
            {stats!.failed > 0 ? <Txt variant="caption" secondary>Не удалось обработать: {stats!.failed} (Настройки → повторить)</Txt> : null}
          </Card>

          <SectionTitle title="Категории" />
          <Card style={{ gap: space.md }}>
            {CATEGORIES.map((c) => {
              const n = stats!.byCategory[c.id] ?? 0;
              return (
                <PressableScale key={c.id} haptic scaleTo={0.98}
                  onPress={() => router.navigate({ pathname: '/screenshots', params: { category: c.id } })}>
                  <View style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Icon name={c.symbol} size={18} color={t.accentInk} />
                      <Txt style={{ flex: 1 }}>{c.title}</Txt>
                      <Txt secondary style={{ fontVariant: ['tabular-nums'] }}>{n}</Txt>
                    </View>
                    <ProgressBar value={total ? n / total : 0} />
                  </View>
                </PressableScale>
              );
            })}
          </Card>
        </>
      ) : null}

      {(recent?.length ?? 0) > 0 ? (
        <>
          <SectionTitle title="Последние" action="Все" onAction={() => router.navigate('/screenshots')} />
          <FlatList horizontal data={recent} keyExtractor={(i) => i.id} showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }} scrollEnabled
            renderItem={({ item }) => (
              <PressableScale onPress={() => openShot(item.id)}>
                <Thumb uri={item.uri} width={96} ratio={0.5} favorite={!!item.is_favorite} />
              </PressableScale>
            )} />
        </>
      ) : null}

      {(favs?.length ?? 0) > 0 ? (
        <>
          <SectionTitle title="Избранное" />
          <FlatList horizontal data={favs} keyExtractor={(i) => i.id} showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
            renderItem={({ item }) => (
              <PressableScale onPress={() => openShot(item.id)}>
                <Thumb uri={item.uri} width={96} ratio={0.5} favorite />
              </PressableScale>
            )} />
        </>
      ) : null}
    </ScrollView>
  );
}
