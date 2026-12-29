import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Header, Screen, useConfirmDiscard } from '@/components';
import { failed } from '@/components/dialog';
import { saveGear, useGear } from '@/components/gear';
import { succeeded } from '@/components/haptic';
import { answeredGear, GearQuestions, NO_ANSWERS, type Answers } from './GearQuestions';

// メニューの「器具」。初回の案内と同じ 2 つの問いを直し、書き換えがあるときだけ出る「確定」で保存して戻る。
export default function GearScreen() {
  const current = useGear();
  // 開いたときの読み込みに失敗していると答えがないので、どちらも選んでいない状態から選ぶ。
  const saved = typeof current === 'object' ? current : NO_ANSWERS;
  const [edited, setEdited] = useState<Answers | null>(null);
  const answers = edited ?? saved;
  const [busy, setBusy] = useState(false);
  const changed = answers.grinder !== saved.grinder || answers.thermometer !== saved.thermometer;
  const gear = answeredGear(answers);
  const allowLeave = useConfirmDiscard(changed);

  async function save() {
    if (gear === null || busy) return;
    setBusy(true);
    try {
      await saveGear(gear);
    } catch (cause) {
      failed('保存できませんでした', '選んだ内容はそのままです。もう一度「確定」を押してください。', cause);
      setBusy(false);
      return;
    }
    succeeded('保存しました');
    allowLeave();
    router.back();
  }

  return (
    <Screen header={<Header title="器具" busy={busy} onBack={() => router.back()} />} footerIdle={!changed} footer={
      <Button label="確定" busy={busy} disabled={!changed || gear === null} onPress={() => { void save(); }} />
    }>
      <GearQuestions answers={answers} disabled={busy} onChange={setEdited} />
    </Screen>
  );
}
