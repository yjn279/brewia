import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, GearSwitches, Header, Screen } from '@/components';
import { failed } from '@/components/dialog';
import { NO_GEAR, saveGear } from '@/components/gear';
import { addFirstPreset } from '@/db';
import { useTheme } from '@/theme';

// 題の行。幅 375 pt の画面に収まる長さで、言葉の切れ目で分ける。
const title = ['スケールと', 'このアプリがあれば、', 'おいしいコーヒーを', '淹れられます'];

// 最初のページ。持っている道具を聞き、「はじめる」で最初のプリセットを入れて答えを残すと、ほかの画面の手前から消える。
export function WelcomeScreen() {
  const { space } = useTheme();
  const [gear, setGear] = useState(NO_GEAR);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      await addFirstPreset();
      await saveGear(gear);
    } catch (cause) {
      failed('はじめられませんでした', 'もう一度「はじめる」を押してください。', cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen header={<Header />} footer={<Button label="はじめる" busy={busy} onPress={() => { void start(); }} />}>
      <View style={{ gap: space.xl }}>
        <AppText variant="figure" maxScale={1} accessibilityRole="header" accessibilityLabel={title.join('')}>{title.join('\n')}</AppText>
        <View style={{ gap: space.sm }}>
          <AppText>持っているものをオンにしてください</AppText>
          <GearSwitches hints gear={gear} onChange={setGear} />
        </View>
      </View>
    </Screen>
  );
}
