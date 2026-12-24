import { router } from 'expo-router';
import { Blank, Button, Fade, Header, Screen } from '@/components';
import { TastingPart } from '@/features/records/Tasting';
import { useTimerParts } from './TimerLayout';

// 味わい。抽出の確定のあとに、記録の画面と同じ味わいの部分（飲んだ人、図、メモ）を書く。
// 「確定」を終えると、中身が薄れて消えてから、次の一杯の用意に替わる。
export default function TasteScreen() {
  const { timer, flight: { state, leaving, takeOff }, tasting, confirm, bead } = useTimerParts();
  const { busy, loadFailed } = timer;
  if (state.status !== 'finished' || !tasting) return null;
  const footer = loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} /> : (
    <Button label="確定" busy={tasting.busy || busy || leaving} disabled={tasting.check.edit === null}
      accessibilityHint="味わいを保存し、次の一杯の用意に戻ります" onPress={() => confirm(() => { takeOff(state); timer.next(); })} />
  );
  return (
    <Screen edges={['top', 'left', 'right']} footer={footer}
      header={<Fade>{!leaving && <Header title="味わい" backLabel="抽出に戻る" busy={tasting.busy || busy} onBack={() => router.back()} />}</Fade>}>
      {loadFailed ? <Blank message="タイマーを読み込めませんでした。" /> : <Fade>{!leaving && <TastingPart tasting={tasting} bean={state.bean} bead={bead} />}</Fade>}
    </Screen>
  );
}
