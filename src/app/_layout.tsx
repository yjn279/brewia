import { useEffect } from 'react';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { keepSynced } from '@/features/account/account';
import { useTheme } from '@/theme';

// タイマーが起点で、ほかの画面はその上に重なる。アプリの外からのリンクで奥の画面を開いても、戻る先にタイマーがある。
export const unstable_settings = { anchor: '(timer)' };

export default function RootLayout() {
  const theme = useTheme();
  useEffect(keepSynced, []);
  // 画面が入れ替わる途中に下地が見えても、アプリの背景色になる。
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: theme.colors.background } }}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* 右へのスワイプで戻るのは Screen が受け持つ。 */}
      <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
        <Stack.Screen name="(timer)" options={{ title: 'タイマー' }} />
        <Stack.Screen name="records/index" options={{ title: '抽出の記録' }} />
        <Stack.Screen name="records/[id]" options={{ title: '抽出の記録' }} />
        <Stack.Screen name="my-page" options={{ title: 'マイページ' }} />
        <Stack.Screen name="account" options={{ title: 'アカウント' }} />
        <Stack.Screen name="people/[id]" options={{ title: 'ゲスト' }} />
        <Stack.Screen name="licenses" options={{ title: 'ライセンス' }} />
      </Stack>
    </ThemeProvider>
  );
}
