import { useState } from 'react';
import { Keyboard, Modal, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Badge, Button, EmptyState, Screen, ScreenHeader, SelectField, TastePad } from '@/components';
import { latestBrew } from '@/logic/defaults';
import { formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';
import { ConditionsEditor } from './ConditionsEditor';
import { describeConditions, validateConditions } from './form';
import { timerSuggestion, type ReadyState } from './model';
import { RunningTimer } from './RunningTimer';
import { useTimer } from './useTimer';

type Timer = ReturnType<typeof useTimer>;

function Preparation({ state, timer, editing, setEditing }: { state: ReadyState; timer: Timer; editing: boolean; setEditing: (open: boolean) => void }) {
  const theme = useTheme();
  const [tasteOpen, setTasteOpen] = useState(false);
  const previous = latestBrew(state.brews.filter((brew) => brew.beanId === state.bean.id));
  const suggestion = timerSuggestion(state);
  const applied = suggestion !== null && suggestion.key === state.appliedSuggestionKey;
  const validated = validateConditions(state.form);
  const disabled = timer.busy || timer.loadFailed;
  return (
    <>
      <SelectField label="使う豆" value={String(state.bean.id)} options={state.beans.map((bean) => ({ value: String(bean.id), label: `${bean.name} ／ ${bean.roaster}` }))} onChange={(id) => { timer.selectBean(id); setEditing(false); }} allowEmpty={false} disabled={disabled} />
      {previous?.taste === null && (
        <View style={{ gap: theme.space.sm }}>
          <AppText variant="heading">前回の味わいは？</AppText>
          <AppText tone="textMuted">1 タップで記録すると、次の一杯の提案が届きます。</AppText>
          <Button label="前回の味わいを記録" variant="secondary" onPress={() => setTasteOpen(true)} disabled={disabled} />
        </View>
      )}
      {suggestion && (
        <View style={{ backgroundColor: theme.colors.accentSurface, padding: theme.space.xl, borderRadius: theme.radius.lg, gap: theme.space.md }}>
          <AppText variant="heading" accessibilityRole="header">{suggestion.kind === 'keep' ? 'この条件を続ける' : '次の一杯に'}</AppText>
          <AppText>{suggestion.reason}</AppText>
          {suggestion.kind === 'adjust' && (applied ? <Badge label="反映済み" tone="accent" /> : <Button label="提案を反映" variant="secondary" disabled={disabled} onPress={timer.apply} />)}
        </View>
      )}
      <View style={{ gap: theme.space.md }}>
        <AppText variant="heading" accessibilityRole="header">抽出条件</AppText>
        <AppText>{validated.valid ? describeConditions(validated.conditions) : '入力内容を確認してください。'}</AppText>
        {!editing && validated.valid && validated.conditions.pours.length > 0 && <AppText variant="caption" tone="textMuted">{validated.conditions.pours.map((pour, index) => `${index + 1} 投目 ${formatClock(pour.time)}・${pour.water} g まで`).join('\n')}</AppText>}
        <Button label={editing ? '条件の調整を閉じる' : '条件を調整'} variant="quiet" disabled={disabled} onPress={() => { Keyboard.dismiss(); setEditing(!editing); }} />
        {editing && <ConditionsEditor form={state.form} onChange={timer.edit} disabled={disabled} />}
      </View>
      <Modal visible={tasteOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setTasteOpen(false)}>
        <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={() => setTasteOpen(false)}>
          <Screen footer={<Button label="閉じる" variant="secondary" onPress={() => setTasteOpen(false)} />}>
            <ScreenHeader title="前回の味わい" />
            <AppText>{state.bean.name}</AppText>
            <AppText tone="textMuted">当てはまる場所を 1 回タップすると保存します。</AppText>
            {timer.error && <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>}
            <TastePad value={null} disabled={disabled} onChange={(taste) => { if (taste !== null) timer.saveTaste(taste, () => setTasteOpen(false)); }} />
          </Screen>
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

export default function TimerScreen() {
  const timer = useTimer();
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const { state, busy, loadFailed } = timer;
  const disabled = busy || loadFailed;
  const footer = state.status === 'ready' ? (
    <Button label={busy ? '準備中…' : '開始'} size="large" disabled={disabled} onPress={() => {
      Keyboard.dismiss();
      setEditing(!validateConditions(state.form).valid);
      timer.start();
    }} accessibilityHint="この豆と条件で計測を始めます" />
  ) : state.status === 'running' ? (
    <View style={{ gap: theme.space.xl }}>
      <Button label={state.endedAt === null ? '終了して保存' : '保存を再試行'} variant="quiet" disabled={disabled} onPress={timer.finish} accessibilityHint="計測を終了し、抽出を記録します" />
      <Button label="ラップ" size="large" disabled={disabled || state.endedAt !== null} onPress={timer.lap} accessibilityHint="注いだ回数と経過時間を記録します" />
    </View>
  ) : undefined;
  return (
    <Screen edges={['top', 'left', 'right']} footer={footer}>
      <ScreenHeader title="タイマー" />
      {timer.notice && <AppText tone="accent" accessibilityLiveRegion="polite">{timer.notice}</AppText>}
      {timer.error && <View style={{ gap: theme.space.sm }}>
        <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>
        <Button label="もう一度読み込む" variant="secondary" disabled={busy} onPress={timer.refresh} />
      </View>}
      {state.status === 'loading' && !timer.error && <AppText tone="textMuted">読み込み中…</AppText>}
      {state.status === 'empty' && <EmptyState title="いつもの豆から、はじめよう" description="豆を登録すると、開始・ラップ・終了だけで一杯の記録が残せます。" action={{ label: '豆を登録', onPress: () => router.push('/beans/new'), disabled }} />}
      {state.status === 'ready' && <Preparation key={state.bean.id} state={state} timer={timer} editing={editing} setEditing={setEditing} />}
      {state.status === 'running' && <RunningTimer state={state} report={timer.report} />}
    </Screen>
  );
}
