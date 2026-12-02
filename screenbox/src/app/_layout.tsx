import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getDb } from '../services/db';
import { refreshAccess, syncLibrary, watchLibrary } from '../services/library';
import { startAnalysis, watchAppState } from '../services/analyzer';
import { useTheme } from '../theme';
import { Txt } from '../components/ui';

export default function RootLayout() {
  const t = useTheme();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopLibrary: (() => void) | undefined;
    let stopState: (() => void) | undefined;
    (async () => {
      try {
        await getDb();
        setReady(true);
        const access = await refreshAccess();
        if (access === 'all' || access === 'limited') {
          stopLibrary = watchLibrary();
          void syncLibrary();
        }
        stopState = watchAppState();
        void startAnalysis();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { stopLibrary?.(); stopState?.(); };
  }, []);

  if (error) {
    return <View style={{ flex: 1, backgroundColor: t.bg, padding: 24, justifyContent: 'center' }}>
      <Txt variant="title">Не удалось открыть базу данных</Txt>
      <Txt secondary style={{ marginTop: 8 }}>{error}</Txt>
    </View>;
  }
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="viewer" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="collection-picker" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.55, 0.9], sheetGrabberVisible: true }} />
        <Stack.Screen name="collection/[id]" options={{ headerShown: true, headerTitle: '', headerTransparent: true, headerTintColor: t.accentInk, headerBackButtonDisplayMode: 'minimal' }} />
        <Stack.Screen name="duplicates" options={{ headerShown: true, headerTitle: 'Дубликаты', headerStyle: { backgroundColor: t.bg }, headerTintColor: t.accentInk, headerTitleStyle: { color: t.text }, headerBackButtonDisplayMode: 'minimal' }} />
      </Stack>
    </SafeAreaProvider>
  );
}
