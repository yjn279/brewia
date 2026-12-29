import { useEffect, useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { concealed } from '@/components/Fade';
import { useGearAnswer } from '@/components/gear';
import { keepSynced } from '@/features/account/account';
import { WelcomeScreen } from '@/features/welcome/WelcomeScreen';
import { useTheme } from '@/theme';

// タイマーが起点で、ほかの画面はその上に重なる。アプリの外からのリンクで奥の画面を開いても、戻る先にタイマーがある。
export const unstable_settings = { anchor: '(timer)' };

export default function RootLayout() {
  const theme = useTheme();
  // 持っている道具を答えていなければ、最初のページを、ほかの画面の手前に重ねる。画面の積み重ねは変えないので、リンクで開いた画面も、答えたあとに見える。
  const asking = useGearAnswer() === null;
  // タイマーが、最初のページを出すかどうかを決めるまで、起動の画像を出しておく。消すのは TimerLayout。
  useLayoutEffect(() => { SplashScreen.preventAutoHideAsync().catch((cause: unknown) => console.error('起動の画像を残せませんでした。', cause)); }, []);
  useEffect(keepSynced, []);
  // 画面が入れ替わる途中に下地が見えても、アプリの背景色になる。
  return (
    <ThemeProvider value={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: theme.colors.background } }}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* collapsable を切るのは、最初のページの出し入れで、画面の積み重ねが作り直されないようにするため。 */}
      <View collapsable={false} style={{ flex: 1 }} {...concealed(asking)}>
        {/* 右へのスワイプで戻るのは Screen が受け持つ。 */}
        <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
          <Stack.Screen name="(timer)" options={{ title: 'タイマー' }} />
          <Stack.Screen name="records/index" options={{ title: '抽出の記録' }} />
          <Stack.Screen name="records/[id]" options={{ title: '抽出の記録' }} />
          <Stack.Screen name="my-page" options={{ title: 'マイページ' }} />
          <Stack.Screen name="account" options={{ title: 'アカウント' }} />
          <Stack.Screen name="people/[id]" options={{ title: 'ゲスト' }} />
          <Stack.Screen name="recipe" options={{ title: 'レシピ' }} />
          <Stack.Screen name="licenses" options={{ title: 'ライセンス' }} />
        </Stack>
      </View>
      {asking && <View style={StyleSheet.absoluteFill}><WelcomeScreen /></View>}
    </ThemeProvider>
  );
}
