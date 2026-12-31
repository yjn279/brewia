import { router } from 'expo-router';
import { Blank, Button, Fade, Header, Screen } from '@/components';
import { TastingPart } from '@/features/records/Tasting';
import { useTimerParts } from './TimerLayout';

// 味わい。抽出の確定のあとに、記録の画面と同じ味わいの部分（飲んだ人、図、メモ）を書く。
// 「確定」を終えると、中身が薄れて消えてから、次の一杯の用意に替わる。主ボタンは、替わるまで同じ位置に出しておく。
export default function TasteScreen() {
  const { timer, flight: { state, leaving, takeOff }, bean, tasting, confirm, bead } = useTimerParts();
  const { loadFailed } = timer;
  const finished = state.status === 'finished' && !leaving && tasting ? { state, tasting } : null;
  const busy = timer.busy || !finished || finished.tasting.busy;
  return (
    <Screen edges={['top', 'left', 'right']}
      header={<Header title={finished ? '味わい' : undefined} backLabel="抽出に戻る" busy={busy} onBack={finished ? () => router.back() : undefined} />}
      footer={loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} /> : (
        <Button label="確定" busy={busy} disabled={finished?.tasting.check.edit === null} accessibilityHint="味わいを保存し、次の一杯の用意に戻ります"
          onPress={() => { if (finished) confirm(() => { takeOff(finished.state); timer.next(); }); }} />
      )}>
      {loadFailed ? <Blank message="タイマーを読み込めませんでした。" /> : <Fade>{finished && <TastingPart tasting={finished.tasting} bean={bean} bead={bead} />}</Fade>}
    </Screen>
  );
}
