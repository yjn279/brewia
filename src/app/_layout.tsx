import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '@/theme';

// アプリの外からのリンクで奥の画面を開いても、戻る先にタブがある。
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const theme = useTheme();
  // 画面が入れ替わる途中に下地が見えても、アプリの背景色になる。
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: theme.colors.background } }}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* 戻るのある画面は、画面のどこからでも右へのスワイプで戻る。 */}
      <Stack screenOptions={{ headerShown: false, fullScreenGestureEnabled: true }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="beans/new" options={{ title: '豆の登録' }} />
        <Stack.Screen name="beans/[id]" options={{ title: '豆の編集' }} />
        <Stack.Screen name="records/[id]" options={{ title: '抽出の記録' }} />
        <Stack.Screen name="people/[id]" options={{ title: 'メニュー / 一緒に飲む人' }} />
      </Stack>
    </ThemeProvider>
  );
}
