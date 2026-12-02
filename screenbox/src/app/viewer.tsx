import React, { useState } from 'react';
import { ActionSheetIOS, Alert, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, PressableScale, Txt } from '../components/ui';
import { confirmDelete, pickCollection } from '../components/common';
import { getShot, setCategoryManual, setFavorite } from '../db/queries';
import { CATEGORIES, categoryInfo } from '../lib/categories';
import { getDb } from '../services/db';
import { useDbQuery } from '../state/useQuery';
import { useApp } from '../state/store';
import { space, useTheme } from '../theme';

export default function Viewer() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: shot, loading } = useDbQuery((db) => getShot(db, id), [id]);
  const [showText, setShowText] = useState(false);

  if (!shot) {
    return <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
      <Txt style={{ color: '#fff' }} secondary>{loading ? '' : 'Скриншот не найден'}</Txt>
      <PressableScale onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, left: 16 }}>
        <Icon name="xmark.circle.fill" size={30} color="#fff" />
      </PressableScale>
    </View>;
  }

  const imgH = shot.width > 0 ? (width * shot.height) / shot.width : height;
  const fav = !!shot.is_favorite;

  const toggleFav = async () => {
    await setFavorite(await getDb(), shot.id, !fav);
    useApp.getState().bump();
  };
  const chooseCategory = () => ActionSheetIOS.showActionSheetWithOptions(
    { title: 'Категория', options: [...CATEGORIES.map((c) => c.title), 'Отмена'], cancelButtonIndex: CATEGORIES.length },
    async (i) => {
      if (i === CATEGORIES.length) return;
      await setCategoryManual(await getDb(), shot.id, CATEGORIES[i].id);
      useApp.getState().bump();
    });

  const text = shot.ocr_text?.trim() ?? '';
  const textInfo = shot.ocr_status === 0 ? 'Этот скриншот ещё не распознан.'
    : shot.ocr_status === 2 ? `Не удалось распознать: ${shot.ocr_error ?? 'неизвестная ошибка'}`
    : text ? text : 'Текст на скриншоте не найден.';

  const actions = [
    { icon: fav ? 'heart.fill' : 'heart', label: 'Избранное', run: toggleFav, tint: fav ? t.accent : '#fff' },
    { icon: 'folder.badge.plus', label: 'Коллекция', run: () => pickCollection([shot.id]), tint: '#fff' },
    { icon: 'tag', label: categoryInfo(shot.category).title, run: chooseCategory, tint: '#fff' },
    { icon: 'text.viewfinder', label: 'Текст', run: () => setShowText((v) => !v), tint: showText ? t.accent : '#fff' },
    { icon: 'trash', label: 'Удалить', run: () => confirmDelete([shot.id], () => router.back()), tint: '#FF6B6B' },
  ] as const;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <ScrollView maximumZoomScale={4} minimumZoomScale={1} bouncesZoom centerContent
        showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ minHeight: height, alignItems: 'center', justifyContent: 'center' }}>
        <Image source={{ uri: shot.uri }} style={{ width, height: imgH }} contentFit="contain" transition={150} />
      </ScrollView>

      <BlurView intensity={50} tint="dark" style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <PressableScale onPress={() => router.back()} haptic><Icon name="xmark.circle.fill" size={30} color="#fff" /></PressableScale>
        <View style={{ flex: 1 }}>
          <Txt variant="caption" style={{ color: '#fff' }} numberOfLines={1}>{shot.filename}</Txt>
          <Txt variant="caption" style={{ color: '#ffffffaa' }}>
            {new Date(shot.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </Txt>
        </View>
      </BlurView>

      {showText ? (
        <View style={[styles.textPanel, { bottom: insets.bottom + 92, backgroundColor: t.card }]}>
          <ScrollView style={{ maxHeight: height * 0.32 }}>
            <Txt selectable>{textInfo}</Txt>
          </ScrollView>
          {text ? (
            <PressableScale haptic onPress={() => Share.share({ message: text }).catch((e) => Alert.alert('Ошибка', String(e)))}
              style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: space.md }}>
              <Icon name="square.and.arrow.up" size={18} color={t.accentInk} />
              <Txt accent variant="caption">Поделиться текстом / копировать</Txt>
            </PressableScale>
          ) : null}
        </View>
      ) : null}

      <BlurView intensity={60} tint="dark" style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {actions.map((a) => (
          <PressableScale key={a.label} haptic onPress={() => void a.run()} style={{ alignItems: 'center', gap: 4, minWidth: 60 }}>
            <Icon name={a.icon} size={24} color={a.tint} />
            <Txt variant="caption" style={{ color: '#fff', fontSize: 11 }} numberOfLines={1}>{a.label}</Txt>
          </PressableScale>
        ))}
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-around', paddingTop: 12, paddingHorizontal: 8 },
  textPanel: { position: 'absolute', left: 12, right: 12, borderRadius: 20, padding: space.lg },
});
