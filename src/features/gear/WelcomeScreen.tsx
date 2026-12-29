import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Screen } from '@/components';
import { failed } from '@/components/dialog';
import { saveGear } from '@/components/gear';
import { createFirstPreset } from '@/db';
import { useTheme } from '@/theme';
import { answeredGear, GearQuestions, NO_ANSWERS } from './GearQuestions';
import { firstPreset } from './model';

// 初回の案内。器具の 2 つの問いに答えて「はじめる」を押すと、最初のプリセットを入れて選び、答えを残してタブに替わる。
export default function WelcomeScreen() {
  const theme = useTheme();
  const [answers, setAnswers] = useState(NO_ANSWERS);
  const [busy, setBusy] = useState(false);
  const gear = answeredGear(answers);

  async function start() {
    if (gear === null || busy) return;
    setBusy(true);
    try {
      await createFirstPreset(firstPreset(gear.thermometer));
      await saveGear(gear);
    } catch (cause) {
      failed('始められませんでした', '選んだ内容はそのままです。もう一度「はじめる」を押してください。', cause);
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label="はじめる" busy={busy} disabled={gear === null} onPress={() => { void start(); }} />}>
      <View style={{ gap: theme.space.xl }}>
        <AppText variant="figure" accessibilityRole="header">スケールとこのアプリで、おいしく淹れられます</AppText>
        <GearQuestions answers={answers} disabled={busy} onChange={setAnswers} />
        <View>
          <AppText variant="label" accessibilityRole="header">最初の一杯</AppText>
          <AppText>豆 10 g（中挽き）、お湯 160 g、3 回注ぎのプリセットを用意しました。自分の淹れ方でも始められ、あとで記録からプリセットに残せます。</AppText>
        </View>
      </View>
    </Screen>
  );
}
