import { useEffect } from 'react';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { keepSynced } from '@/features/account/account';
import { useTheme } from '@/theme';

// アプリの外からのリンクで奥の画面を開いても、戻る先にタブがある。
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const theme = useTheme();
  useEffect(keepSynced, []);
  // 画面が入れ替わる途中に下地が見えても、アプリの背景色になる。
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: theme.colors.background } }}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* 右へのスワイプで戻るのは Screen が受け持つ。 */}
      <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="beans/new" options={{ title: '豆の登録' }} />
        <Stack.Screen name="beans/[id]" options={{ title: '豆の編集' }} />
        <Stack.Screen name="records/[id]" options={{ title: '抽出の記録' }} />
        <Stack.Screen name="people/[id]" options={{ title: 'ゲスト' }} />
        <Stack.Screen name="account" options={{ title: 'アカウント' }} />
        <Stack.Screen name="licenses" options={{ title: 'ライセンス' }} />
      </Stack>
    </ThemeProvider>
  );
}
