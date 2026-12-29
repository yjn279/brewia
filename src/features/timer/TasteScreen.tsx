import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { router } from 'expo-router';
import { Blank, Button, Fade, Header, Screen } from '@/components';
import { BeanSheet } from '@/features/beans/BeanChooser';
import { TastingPart } from '@/features/records/Tasting';
import { useTimerParts } from './TimerLayout';

// 味わい。抽出の確定のあとに、記録の画面と同じ味わいの部分（飲んだ人、図、メモ）を書く。
// 豆を指定せずに淹れたら、「確定」で使った豆を選ぶ面を出し、選ぶと続きに進む。閉じると、この画面に残る。
// 「確定」を終えると、中身が薄れて消えてから、次の一杯の用意に替わる。主ボタンは、替わるまで同じ位置に出しておく。
export default function TasteScreen() {
  const { timer, flight: { state, leaving, takeOff }, bean, chooseBean, tasting, confirm, bead } = useTimerParts();
  const { loadFailed } = timer;
  const finished = state.status === 'finished' && !leaving && tasting ? { state, tasting } : null;
  const busy = timer.busy || !finished || finished.tasting.busy;
  const proceed = () => { if (finished) confirm(() => { takeOff(finished.state); timer.next(); }); };
  const [asking, setAsking] = useState(false);
  // 使った豆を選ぶ面で選んだ豆の番号（豆なしは null）。closed は面が閉じきったこと。
  const [picked, setPicked] = useState<{ beanId: number | null; closed: boolean } | null>(null);
  const resumed = useRef(picked);
  // 面が閉じきり、下書きに豆が入ってから、「確定」の続きを一度だけ行う。豆を付けられなかったときは、この画面に残る。
  const resume = useEffectEvent(() => {
    if (!picked?.closed || timer.busy || resumed.current === picked) return;
    resumed.current = picked;
    if (finished?.tasting.draft.beanId === picked.beanId) proceed();
  });
  useEffect(() => resume(), [picked, timer.busy]);
  const confirmTaste = () => {
    if (!finished) return;
    if (finished.tasting.draft.beanId !== null) return proceed();
    Keyboard.dismiss();
    setPicked(null);
    setAsking(true);
  };
  return (
    <Screen edges={['top', 'left', 'right']}
      header={<Fade>{finished && <Header title="味わい" backLabel="抽出に戻る" busy={busy} onBack={() => router.back()} />}</Fade>}
      footer={loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} /> : (
        <Button label="確定" busy={busy} disabled={finished?.tasting.check.edit === null} accessibilityHint="味わいを保存し、次の一杯の用意に戻ります"
          onPress={confirmTaste} />
      )}>
      {loadFailed ? <Blank message="タイマーを読み込めませんでした。" /> : <Fade>{finished && <TastingPart tasting={finished.tasting} bean={bean} bead={bead} />}</Fade>}
      {finished && (
        <BeanSheet title="使った豆" emptyTitle="指定しない" open={asking} bean={bean} beans={finished.state.beans} brews={finished.state.brews}
          onChoose={(chosen, beans) => { chooseBean(chosen, beans); setPicked({ beanId: chosen?.id ?? null, closed: false }); }}
          onClose={() => setAsking(false)} onClosed={() => setPicked((current) => current && { ...current, closed: true })} />
      )}
    </Screen>
  );
}
