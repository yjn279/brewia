import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Blank, Button, CellGroup, Fade, Header, HeaderTip, Screen } from '@/components';
import { useGear } from '@/components/gear';
import { GlassFade } from '@/components/Glass';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { NewPreset } from '@/features/presets/PresetForm';
import { TastingPart } from '@/features/records/Tasting';
import { useTheme } from '@/theme';
import { timerTips } from './model';
import { useTimerParts } from './TimerLayout';

// 味わい。抽出の確定のあとに、記録の画面と同じ味わいの部分（飲んだ人、図、メモ）を書く。
// 保存してある抽出が豆なしなら、いちばん上で使った豆を聞く。選んだ豆は、ほかの書き換えと一緒に「確定」で保存する。上端のしおりで、この淹れ方をプリセットに登録できる。
// 「確定」を終えると、中身が薄れて消えてから、次の一杯の用意に替わる。主ボタンは、替わるまで同じ位置に出しておく。
export default function TasteScreen() {
  const { space } = useTheme();
  const { timer, flight: { state, leaving, takeOff }, bean, chooseBean, tasting, confirm, bead } = useTimerParts();
  const gear = useGear();
  const { loadFailed } = timer;
  const finished = state.status === 'finished' && !leaving && tasting ? { state, tasting } : null;
  const busy = timer.busy || !finished || finished.tasting.busy;
  // 「確定」を押すと、保存した抽出に豆が入っても、中身が薄れるまで欄を残す。
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  const unnamed = confirmed ?? finished?.tasting.brew.beanId === null;
  return (
    <Screen
      header={<>
        <Header title={finished ? '味わい' : undefined} backLabel="抽出に戻る" busy={busy} onBack={finished ? () => router.back() : undefined}>
          <GlassFade>{finished && <NewPreset recipe={finished.tasting.draft} bean={bean} presets={finished.state.presets} busy={busy} onAdded={timer.refresh} />}</GlassFade>
        </Header>
        <HeaderTip id={finished && timerTips(finished.state, gear).includes('savePreset') ? 'savePreset' : null} icons={1} />
      </>}
      footer={loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} /> : (
        <Button label="確定" busy={busy} disabled={finished?.tasting.check.edit === null} accessibilityHint="味わいを保存し、次の一杯の用意に戻ります"
          onPress={() => {
            if (!finished) return;
            setConfirmed(unnamed);
            confirm(() => { takeOff(finished.state); timer.next(); });
          }} />
      )}>
      {loadFailed ? <Blank message="タイマーを読み込めませんでした。" /> : (
        <Fade>
          {finished && (
            <View style={{ gap: space.xl }}>
              {unnamed && (
                <CellGroup pad={space.none}>
                  <BeanChooser used bean={bean} beans={finished.state.beans} brews={finished.state.brews} disabled={busy} onChoose={chooseBean} onChange={(_, done) => timer.reloadBeans(done)} />
                </CellGroup>
              )}
              <TastingPart tasting={finished.tasting} bean={bean} bead={bead} />
            </View>
          )}
        </Fade>
      )}
    </Screen>
  );
}
