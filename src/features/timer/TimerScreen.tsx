import { useState, type ReactNode } from 'react';
import { Keyboard, Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, ConditionFacts, ConditionsEditor, Icon, Loading, OptionSheet, Screen, TasteGlyph } from '@/components';
import { describeTaste } from '@/components/taste';
import type { Brew } from '@/domain/types';
import { nextPourStep } from '@/logic/pours';
import { useTheme } from '@/theme';
import { validateConditions } from '@/components/conditions';
import { ClockFace } from './ClockFace';
import { previousBrew, spokenSuggestion, suggestionDeltas, timerSuggestion, type ReadyState, type RunningState } from './model';
import { RunningTimer } from './RunningTimer';
import { SAVED_NOTICE } from './storage';
import { useTimer } from './useTimer';

type Timer = ReturnType<typeof useTimer>;

// 条件の調整を下から出す。見出しは置かず、閉じるのは「完了」か下へのスワイプ。
function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Screen footer={<Button label="完了" accessibilityLabel="条件の調整を閉じる" variant="secondary" onPress={onClose} />}>
          {children}
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}

function BeanPicker({ state, timer, disabled }: { state: ReadyState; timer: Timer; disabled: boolean }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLanguage="ja-JP"
        accessibilityLabel="使う豆"
        accessibilityValue={{ text: state.bean ? `${state.bean.name}、${state.bean.roaster}` : 'なし' }}
        accessibilityHint="選択肢を開きます"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', alignSelf: 'center', maxWidth: '100%', gap: theme.space.sm,
          minHeight: theme.size.touch, paddingHorizontal: theme.space.lg, justifyContent: 'center',
          opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
        })}
      >
        <AppText variant="label" tone={disabled ? 'disabledText' : 'text'} numberOfLines={1}>{state.bean?.name ?? '—'}</AppText>
        <Icon name="choose" tone="accent" size="small" />
      </Pressable>
      <OptionSheet
        title="豆"
        open={open}
        value={state.bean ? String(state.bean.id) : null}
        options={state.beans.map((bean) => ({ value: String(bean.id), label: bean.name, description: bean.roaster }))}
        allowEmpty
        onClose={() => setOpen(false)}
        onChoose={(id) => { timer.selectBean(id); setOpen(false); }}
      />
    </>
  );
}

// 前回の抽出の自分の味わいの小さな図。提案の理由になり、押すとその抽出の記録の画面が開く。
function PreviousTaste({ previous, disabled }: { previous: Brew; disabled: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel="前回の味わい"
      accessibilityValue={{ text: describeTaste(previous.taste) }}
      accessibilityHint="記録を開きます"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => router.push({ pathname: '/records/[id]', params: { id: previous.id } })}
      style={({ pressed }) => ({
        minWidth: theme.size.touch, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center',
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      })}
    >
      <TasteGlyph value={previous.taste} />
    </Pressable>
  );
}

// 提案。続けるときは続ける印、変えるときは反映のボタンを添える。
function Suggestion({ suggestion, applied, disabled, onApply }: {
  suggestion: NonNullable<ReturnType<typeof timerSuggestion>>; applied: boolean; disabled: boolean; onApply: () => void;
}) {
  const theme = useTheme();
  const keep = suggestion.kind === 'keep';
  const applicable = !keep && suggestion.changes.some((change) => change.applied);
  return (
    <>
      <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spokenSuggestion(suggestion, applied) }}
        style={{ minWidth: theme.size.touch, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center' }}>
        {keep && <Icon name="keep" tone="accent" />}
      </View>
      {applicable && !applied && <Button label="反映" accessibilityLabel="提案を反映" variant="secondary" disabled={disabled} onPress={onApply} />}
    </>
  );
}

function Preparation({ state, timer, editing, setEditing }: { state: ReadyState; timer: Timer; editing: boolean; setEditing: (open: boolean) => void }) {
  const theme = useTheme();
  const previous = previousBrew(state);
  const validated = validateConditions(state.form);
  const disabled = timer.busy || timer.loadFailed;
  const saved = timer.notice === SAVED_NOTICE;
  const suggestion = timerSuggestion(state);
  const applied = suggestion !== null && suggestion.key === state.appliedSuggestionKey;
  return (
    <>
      <BeanPicker state={state} timer={timer} disabled={disabled} />
      <View style={{ gap: theme.space.lg }}>
        {/* 保存の印の行は常に場所を取り、印の有無で時計が動かないようにする。 */}
        <View style={{ alignItems: 'center', minHeight: theme.size.icon }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {saved && <Icon name="saved" tone="accent" />}
        </View>
        <ClockFace text="0:00" label="経過時間 0:00" />
        {validated.valid
          ? <ConditionFacts conditions={validated.conditions} deltas={suggestion ? suggestionDeltas(suggestion, applied) : undefined} onPress={() => setEditing(true)} disabled={disabled} />
          : <Button label="入力内容を確認してください。" variant="destructive" disabled={disabled} onPress={() => setEditing(true)} />}
      </View>
      {previous && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.lg, minHeight: theme.size.control }}>
          <PreviousTaste previous={previous} disabled={disabled} />
          {suggestion && <Suggestion suggestion={suggestion} applied={applied} disabled={disabled} onApply={timer.apply} />}
        </View>
      )}
      <Sheet open={editing} onClose={() => { Keyboard.dismiss(); setEditing(false); }}>
        <ConditionsEditor form={state.form} onChange={timer.edit} disabled={disabled} />
      </Sheet>
    </>
  );
}

// 投目のボタン。注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。
function PourButton({ state, disabled, onPress, style }: { state: RunningState; disabled: boolean; onPress: () => void; style?: { flex: number } }) {
  const step = nextPourStep(state.session.pours);
  return (
    <Button label={`${step.number}投目`} accessibilityLabel={`${step.number} 投目の${step.phase === 'start' ? '注ぎ始め' : '注ぎ終わり'}`} size="large"
      disabled={disabled || state.endedAt !== null} onPress={onPress} style={style} />
  );
}

export default function TimerScreen() {
  const timer = useTimer();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const [editing, setEditing] = useState(false);
  const { state, busy, loadFailed } = timer;
  const disabled = busy || loadFailed;
  const stacked = fontScale >= theme.layout.buttonStackFontScale;
  const startControl = state.status === 'ready' && (
    <Button label="開始" size="large" busy={busy} disabled={disabled} onPress={() => {
      Keyboard.dismiss();
      setEditing(!validateConditions(state.form).valid);
      timer.start();
    }} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />
  );
  const runningControls = state.status === 'running' && (
    <View style={{ flexDirection: stacked ? 'column-reverse' : 'row', gap: theme.space.sm }}>
      <Button label={state.endedAt === null ? '終了' : '保存を再試行'} accessibilityLabel={state.endedAt === null ? '終了して保存' : '保存を再試行'} variant="secondary" size="large" disabled={disabled} onPress={timer.finish} accessibilityHint="計測を終了し、抽出を記録します" style={stacked ? undefined : { flex: 1 }} />
      <PourButton state={state} disabled={disabled} onPress={timer.pour} style={stacked ? undefined : { flex: 1 }} />
    </View>
  );
  return (
    <Screen edges={['top', 'left', 'right']} footer={startControl || runningControls || undefined} contentStyle={{ gap: theme.space.lg, paddingBottom: theme.space.lg }}>
      {timer.notice && !(state.status === 'ready' && timer.notice === SAVED_NOTICE) && <AppText tone="accent" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{timer.notice}</AppText>}
      {timer.error && <View style={{ gap: theme.space.sm }}>
        <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>
        <Button label="もう一度読み込む" variant="secondary" disabled={busy} onPress={timer.refresh} />
      </View>}
      {state.status === 'loading' && !timer.error && <Loading />}
      {state.status === 'ready' && <Preparation key={state.bean?.id ?? 'none'} state={state} timer={timer} editing={editing} setEditing={setEditing} />}
      {state.status === 'running' && <RunningTimer state={state} report={timer.report} />}
    </Screen>
  );
}
