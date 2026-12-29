import { useEffect, useState } from 'react';
import { DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { hasHistory, loadGear, useGear } from '@/components/gear';
import { listBeans, listBrews, loadTimerSession } from '@/db';
import { keepSynced } from '@/features/account/account';
import { useTheme } from '@/theme';

// アプリの外からのリンクで奥の画面を開いても、戻る先にタブがある。
export const unstable_settings = { anchor: '(tabs)' };

// 器具の答えを読み終えるまで起動の画像を出したままにして、初回の案内の前にタイマーが一瞬見えないようにする。
SplashScreen.preventAutoHideAsync().catch((cause: unknown) => console.error('起動の画像を出したままにできませんでした。', cause));

async function isExistingUser() {
  const [beans, brews, session] = await Promise.all([listBeans(), listBrews(), loadTimerSession()]);
  return hasHistory({ beans, brews, session });
}

export default function RootLayout() {
  const theme = useTheme();
  const gear = useGear();
  // 読み込みに失敗したら、タブを出し、タイマーの「もう一度読み込む」に任せる。
  const [failed, setFailed] = useState(false);
  const loading = gear === 'loading' && !failed;
  useEffect(keepSynced, []);
  useEffect(() => {
    loadGear(isExistingUser).catch((cause: unknown) => {
      console.error('器具の答えを読み込めませんでした。', cause);
      setFailed(true);
    });
  }, []);
  useEffect(() => { if (!loading) SplashScreen.hide(); }, [loading]);
  if (loading) return null;
  const welcome = gear === 'unanswered';
  // 画面が入れ替わる途中に下地が見えても、アプリの背景色になる。
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: theme.colors.background } }}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* 右へのスワイプで戻るのは Screen が受け持つ。 */}
      <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
        <Stack.Protected guard={welcome}>
          <Stack.Screen name="welcome" options={{ title: 'はじめに' }} />
        </Stack.Protected>
        <Stack.Protected guard={!welcome}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="beans/new" options={{ title: '豆の登録' }} />
          <Stack.Screen name="beans/[id]" options={{ title: '豆の編集' }} />
          <Stack.Screen name="records/[id]" options={{ title: '抽出の記録' }} />
          <Stack.Screen name="people/[id]" options={{ title: 'ゲスト' }} />
          <Stack.Screen name="licenses" options={{ title: 'ライセンス' }} />
          <Stack.Screen name="gear" options={{ title: '器具' }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
