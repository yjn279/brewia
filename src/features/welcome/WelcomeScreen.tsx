import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, GearSwitches, Header, Screen, Section } from '@/components';
import { failed } from '@/components/dialog';
import { answerGear, reloadBeforeAnswer } from '@/components/gear';
import { addFirstPreset } from '@/db';
import type { Gear } from '@/domain/types';
import { useTheme } from '@/theme';

// 先頭の文。幅 375 pt の画面で言葉の途中で折り返さないように、言葉の切れ目で行を分ける。
const lead = ['スケールと', 'このアプリがあれば、', 'おいしいコーヒーを', '淹れられます'];

// 最初のページ。持っている道具を聞き、「はじめる」で最初のプリセットを入れて、答えを残す。
export function WelcomeScreen() {
  const { space } = useTheme();
  const [gear, setGear] = useState<Gear>({ grinder: false, thermometer: false });
  const [busy, setBusy] = useState(false);
  const start = () => {
    setBusy(true);
    // 答えを残すと閉じるので、プリセットを入れて下のタイマーに読み直させてから残す。
    addFirstPreset(gear).then(reloadBeforeAnswer).then(() => answerGear(gear)).catch((cause: unknown) => {
      setBusy(false);
      failed('始められませんでした', 'もう一度「はじめる」を押してください。', cause);
    });
  };
  return (
    <Screen header={<Header />} footer={<Button label="はじめる" busy={busy} onPress={start} />}>
      <View style={{ gap: space.xl }}>
        <AppText variant="figure" accessibilityLabel={lead.join('')}>{lead.join('\n')}</AppText>
        <Section title="持っているもの"><GearSwitches hints gear={gear} onChange={setGear} /></Section>
      </View>
    </Screen>
  );
}
