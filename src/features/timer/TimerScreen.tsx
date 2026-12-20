import { useState, type ReactNode } from 'react';
import { Keyboard, Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import { AppText, Badge, Button, ConditionFacts, ConditionsEditor, EmptyState, OptionSheet, Screen, ScreenHeader, TastePad } from '@/components';
import { latestBrew } from '@/logic/defaults';
import { useTheme } from '@/theme';
import { validateConditions } from '@/components/conditions';
import { ClockFace } from './ClockFace';
import { timerSuggestion, type ReadyState } from './model';
import { RunningTimer } from './RunningTimer';
import { SAVED_NOTICE } from './storage';
import { useTimer } from './useTimer';

type Timer = ReturnType<typeof useTimer>;

function Sheet({ open, title, onClose, closeLabel, closeAccessibilityLabel, children }: {
  open: boolean; title: string; onClose: () => void; closeLabel: string; closeAccessibilityLabel?: string; children: ReactNode;
}) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Screen footer={<Button label={closeLabel} accessibilityLabel={closeAccessibilityLabel} variant="secondary" onPress={onClose} />}>
          <ScreenHeader title={title} />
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
        accessibilityValue={{ text: `${state.bean.name}、${state.bean.roaster}` }}
        accessibilityHint="選択肢を開きます"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: theme.space.md,
          minHeight: theme.size.control, paddingHorizontal: theme.space.lg, paddingVertical: theme.space.md,
          borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface,
          opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
        })}
      >
        <View style={{ flex: 1, gap: theme.space.xs }}>
          <AppText variant="label" tone={disabled ? 'disabledText' : 'text'} numberOfLines={1}>{state.bean.name}</AppText>
          <AppText variant="caption" tone="textMuted" numberOfLines={1}>{state.bean.roaster}</AppText>
        </View>
        <SymbolView name="chevron.up.chevron.down" tintColor={theme.colors.accent} size={theme.size.chevron} weight="semibold" />
      </Pressable>
      <OptionSheet
        title="使う豆"
        open={open}
        value={String(state.bean.id)}
        options={state.beans.map((bean) => ({ value: String(bean.id), label: bean.name, description: bean.roaster }))}
        allowEmpty={false}
        onClose={() => setOpen(false)}
        onChoose={(id) => { timer.selectBean(id); setOpen(false); }}
      />
    </>
  );
}

function Suggestion({ state, timer, disabled }: { state: ReadyState; timer: Timer; disabled: boolean }) {
  const theme = useTheme();
  const suggestion = timerSuggestion(state);
  if (!suggestion) return null;
  const applied = suggestion.key === state.appliedSuggestionKey;
  const { changes } = suggestion;
  return (
    <View style={{ backgroundColor: theme.colors.accentSurface, padding: theme.space.lg, borderRadius: theme.radius.lg, gap: theme.space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.sm }}>
        <AppText variant="overline" tone="accent" accessibilityRole="header">{suggestion.kind === 'keep' ? 'この条件を続ける' : '次の一杯に'}</AppText>
        {suggestion.kind === 'adjust' && changes.some((line) => line.applied) && (applied
          ? <Badge label="反映済み" tone="accent" />
          : <Button label="提案を反映" variant="secondary" disabled={disabled} onPress={timer.apply} />)}
      </View>
      {suggestion.kind === 'keep' ? <AppText variant="caption" tone="textMuted">{changes[0].basis}</AppText> : changes.map((line) => (
        <View key={line.change} style={{ gap: theme.space.xxs }}>
          <AppText variant="label">{line.change}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.sm }}>
            <AppText variant="caption" tone="textMuted">{line.basis}</AppText>
            {!line.applied && <Badge label="手元で調整" tone="warning" />}
          </View>
        </View>
      ))}
      {applied && changes.some((line) => !line.applied) && <AppText variant="caption" tone="textMuted">{'「手元で調整」の項目は反映されません。\n淹れるときに合わせてください。'}</AppText>}
    </View>
  );
}

function Preparation({ state, timer, editing, setEditing }: { state: ReadyState; timer: Timer; editing: boolean; setEditing: (open: boolean) => void }) {
  const theme = useTheme();
  const [tasteOpen, setTasteOpen] = useState(false);
  const previous = latestBrew(state.brews.filter((brew) => brew.beanId === state.bean.id));
  const validated = validateConditions(state.form);
  const disabled = timer.busy || timer.loadFailed;
  const pours = validated.valid ? validated.conditions.pours.length : 0;
  const saved = timer.notice === SAVED_NOTICE;
  return (
    <>
      <BeanPicker state={state} timer={timer} disabled={disabled} />
      <View style={{ gap: theme.space.sm }}>
        {/* 保存の知らせの行は常に場所を取り、知らせの有無で時計が動かないようにする。 */}
        <AppText variant="overline" tone="accent" numberOfLines={1} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite" accessibilityElementsHidden={!saved} importantForAccessibility={saved ? 'auto' : 'no-hide-descendants'}>{saved ? SAVED_NOTICE : '\u00A0'}</AppText>
        <ClockFace text="0:00" label="経過時間 0:00" />
        {validated.valid ? <ConditionFacts conditions={validated.conditions} /> : <AppText tone="danger" style={{ textAlign: 'center' }}>入力内容を確認してください。</AppText>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: theme.space.md }}>
          {pours > 0 && <AppText variant="caption" tone="textMuted">注湯の手順 {pours} 回</AppText>}
          <Button label="条件を調整" variant="quiet" disabled={disabled} onPress={() => setEditing(true)} style={{ paddingHorizontal: theme.space.sm }} />
        </View>
      </View>
      {/* 味わいの記録と提案は、開始の真上に寄せる。 */}
      <View style={{ marginTop: 'auto', gap: theme.space.lg }}>
        {previous?.taste === null && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.md, padding: theme.space.lg, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface }}>
            <View style={{ flexGrow: 1, flexBasis: theme.layout.halfBasis, gap: theme.space.xs }}>
              <AppText variant="label">前回の味わいは？</AppText>
              <AppText variant="caption" tone="textMuted">{saved ? '飲んだら、1 タップで記録できます。次の一杯の提案が出ます。' : '記録すると、次の一杯の提案が出ます。'}</AppText>
            </View>
            <Button label="前回の味わいを記録" variant="secondary" onPress={() => setTasteOpen(true)} disabled={disabled} />
          </View>
        )}
        <Suggestion state={state} timer={timer} disabled={disabled} />
      </View>
      <Sheet open={editing} title="抽出条件" closeLabel="完了" closeAccessibilityLabel="条件の調整を閉じる" onClose={() => { Keyboard.dismiss(); setEditing(false); }}>
        <ConditionsEditor form={state.form} onChange={timer.edit} disabled={disabled} />
      </Sheet>
      <Sheet open={tasteOpen} title="前回の味わい" closeLabel="閉じる" onClose={() => setTasteOpen(false)}>
        <AppText tone="textMuted" numberOfLines={2}>{state.bean.name}</AppText>
        {timer.error && <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>}
        <TastePad value={null} disabled={disabled} onChange={(taste) => { if (taste !== null) timer.saveTaste(taste, () => setTasteOpen(false)); }} />
      </Sheet>
    </>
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
    <Button label={busy ? '準備中…' : '開始'} size="large" disabled={disabled} onPress={() => {
      Keyboard.dismiss();
      setEditing(!validateConditions(state.form).valid);
      timer.start();
    }} accessibilityHint="この豆と条件で計測を始めます" />
  );
  const runningControls = state.status === 'running' && (
    <View style={{ flexDirection: stacked ? 'column-reverse' : 'row', gap: theme.space.md }}>
      <Button label={state.endedAt === null ? '終了して保存' : '保存を再試行'} variant="secondary" size="large" disabled={disabled} onPress={timer.finish} accessibilityHint="計測を終了し、抽出を記録します" style={stacked ? undefined : { flex: 1 }} />
      <Button label="ラップ" size="large" disabled={disabled || state.endedAt !== null} onPress={timer.lap} accessibilityHint="注いだ回数と経過時間を記録します" style={stacked ? undefined : { flex: 1 }} />
    </View>
  );
  return (
    <Screen edges={['top', 'left', 'right']} footer={startControl || runningControls || undefined} contentStyle={{ gap: theme.space.lg, paddingBottom: theme.space.lg }}>
      {timer.notice && !(state.status === 'ready' && timer.notice === SAVED_NOTICE) && <AppText tone="accent" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{timer.notice}</AppText>}
      {timer.error && <View style={{ gap: theme.space.sm }}>
        <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>
        <Button label="もう一度読み込む" variant="secondary" disabled={busy} onPress={timer.refresh} />
      </View>}
      {state.status === 'loading' && !timer.error && <AppText tone="textMuted">読み込み中…</AppText>}
      {state.status === 'empty' && <EmptyState title="いつもの豆から、はじめよう" description={'豆を登録すると、\n開始・ラップ・終了だけで\n一杯の記録が残ります。'} action={{ label: '豆を登録', onPress: () => router.push('/beans/new'), disabled }} />}
      {state.status === 'ready' && <Preparation key={state.bean.id} state={state} timer={timer} editing={editing} setEditing={setEditing} />}
      {state.status === 'running' && <RunningTimer state={state} report={timer.report} />}
    </Screen>
  );
}
