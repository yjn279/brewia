import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '@/theme';

export default function RootLayout() {
  const theme = useTheme();
  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="beans/new" options={{ title: '豆の登録' }} />
        <Stack.Screen name="beans/[id]" options={{ title: '豆の編集' }} />
        <Stack.Screen name="records/[id]" options={{ title: '抽出の記録' }} />
      </Stack>
    </>
  );
}
