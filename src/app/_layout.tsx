import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '@/theme';

// アプリの外からのリンクで奥の画面を開いても、戻る先にタブがある。
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const theme = useTheme();
  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* 戻るのある画面は、画面のどこからでも右へのスワイプで戻る。 */}
      <Stack screenOptions={{ headerShown: false, fullScreenGestureEnabled: true, contentStyle: { backgroundColor: theme.colors.background } }}>
        {/* タブが現れるのは、起動したときのほかは、案内と入れ替わるときだけ。 */}
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="guide" options={{ title: '使い方', animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="beans/new" options={{ title: '豆の登録' }} />
        <Stack.Screen name="beans/[id]" options={{ title: '豆の編集' }} />
        <Stack.Screen name="records/[id]" options={{ title: '抽出の記録' }} />
        <Stack.Screen name="people/[id]" options={{ title: '自分と一緒に飲む人' }} />
      </Stack>
    </>
  );
}
