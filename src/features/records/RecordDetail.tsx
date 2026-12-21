import { useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Keyboard, View, useWindowDimensions } from 'react-native';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppText, BeanChooser, Button, ConditionsEditor, Icon, IconButton, IssueText, Screen, StepLine, TastePad, TextField } from '@/components';
import { describeTaste } from '@/components/taste';
import { deleteBrew, updateBrew } from '@/db';
import type { Bean, Brew, Taste } from '@/domain/types';
import { formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';
import { GuestSheet } from './GuestSheet';
import { checkRecord, recordDraft, recordEntry, spokenPour, type RecordDraft, type RecordEntry } from './model';

// 保存したあとの書いている内容。保存済みの内容に、まだ味わいを選んでいない、新しく足したゲストを残す。
function draftAfterSave(saved: Brew, before: Brew, draft: RecordDraft): RecordDraft {
  const next = recordDraft(saved);
  const known = new Set([...before.guests, ...saved.guests].map((guest) => guest.name));
  return { ...next, guests: [...next.guests, ...draft.guests.filter((guest) => guest.taste === null && !known.has(guest.name))] };
}

// 1 つの抽出の記録。いつでも書ける 1 つの画面で、書き換えは「確定」でまとめて保存する。
// 上から、戻る・豆・削除、日時、飲んだ人、味わいの図、総抽出時間、投目と累計湯量、条件、メモ。
export function RecordDetail({ initial, beans, guestNames }: { initial: RecordEntry; beans: Bean[]; guestNames: string[] }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const [entry, setEntry] = useState(initial);
  const [draft, setDraft] = useState<RecordDraft>(() => recordDraft(initial.brew));
  // person は図に出している人。null は自分、文字はゲストの名前。
  const [person, setPerson] = useState<string | null>(null);
  const [pastNames, setPastNames] = useState(guestNames);
  const [adding, setAdding] = useState(false);
  const [operation, setOperation] = useState<'save' | 'delete' | null>(null);
  const busyRef = useRef(false);
  const busy = operation !== null;
  const { brew } = entry;
  const check = checkRecord(brew, draft);
  const bean = draft.beanId === null ? null : beans.find((candidate) => candidate.id === draft.beanId);
  if (bean === undefined) throw new Error('抽出に対応する豆が見つかりません。');

  const guest = person === null ? null : draft.guests.find((candidate) => candidate.name === person);
  if (guest === undefined) throw new Error('選んだ飲んだ人が見つかりません。');
  const taste = guest === null ? draft.taste : guest.taste;
  const savedTaste = person === null ? brew.taste : brew.guests.find((candidate) => candidate.name === person)?.taste ?? null;
  const setTaste = (value: Taste | null) => setDraft((current) => person === null
    ? { ...current, taste: value }
    : { ...current, guests: current.guests.map((candidate) => (candidate.name === person ? { ...candidate, taste: value } : candidate)) });

  function back() {
    if (busyRef.current) return;
    if (!check.changed) { router.back(); return; }
    Keyboard.dismiss();
    Alert.alert('変更を破棄しますか？', undefined, [
      { text: '続ける', style: 'cancel' },
      { text: '破棄して戻る', style: 'destructive', onPress: () => router.back() },
    ], { userInterfaceStyle: theme.scheme });
  }

  async function confirm() {
    const edit = check.edit;
    if (busyRef.current || !check.changed || edit === null) return;
    busyRef.current = true;
    setOperation('save');
    Keyboard.dismiss();
    try {
      const saved = await updateBrew(brew.id, edit);
      const next = draftAfterSave(saved, brew, draft);
      setEntry(recordEntry(saved, saved.beanId === null ? null : beans.find((candidate) => candidate.id === saved.beanId) ?? null));
      setDraft(next);
      if (person !== null && !next.guests.some((candidate) => candidate.name === person)) setPerson(null);
      setPastNames((current) => [...new Set([...saved.guests.map((candidate) => candidate.name), ...current])]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
      AccessibilityInfo.announceForAccessibility('保存しました');
    } catch (cause) {
      console.error('抽出の記録を保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', [{ text: '閉じる' }]);
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  async function remove() {
    if (busyRef.current) return;
    busyRef.current = true;
    setOperation('delete');
    try {
      await deleteBrew(brew.id);
    } catch (cause) {
      console.error('抽出の記録を削除できませんでした。', cause);
      Alert.alert('削除できませんでした', 'もう一度削除してください。', [{ text: '閉じる' }]);
      busyRef.current = false;
      setOperation(null);
      return;
    }
    router.back();
  }

  function confirmDelete() {
    if (busyRef.current) return;
    Keyboard.dismiss();
    Alert.alert('この抽出の記録を削除しますか？', `${entry.spokenDate}の${entry.bean ? `「${entry.bean.name}」の` : ''}記録を削除します。元に戻すことはできません。`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { void remove(); } },
    ], { userInterfaceStyle: theme.scheme });
  }

  const personButton = (name: string | null, value: Taste | null) => (
    <Button
      key={name ?? ''}
      label={name ?? '自分'}
      icon={name === null ? 'self' : undefined}
      iconOnly={name === null}
      selected={person === name}
      accessibilityValue={describeTaste(value)}
      disabled={busy}
      onPress={() => setPerson(name)}
    />
  );

  return (
    <Screen footer={
      <Button label="確定" accessibilityHint="書き換えを保存します" busy={operation === 'save'} disabled={busy || !check.changed || check.edit === null} onPress={() => { void confirm(); }} />
    }>
      <Stack.Screen options={{ gestureEnabled: !busy && !check.changed }} />
      <View style={{ gap: theme.space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -theme.space.sm }}>
          <IconButton icon="back" label="戻る" disabled={busy} onPress={back} />
          <BeanChooser bean={bean} beans={beans} disabled={busy} onChoose={(chosen) => setDraft((current) => ({ ...current, beanId: chosen?.id ?? null }))} />
          <IconButton icon="delete" label="この抽出の記録を削除" tone="danger" disabled={busy} onPress={confirmDelete} />
        </View>
        <AppText variant="caption" tone="textMuted" accessibilityLabel={entry.spokenDate} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{entry.date}</AppText>
      </View>
      <View style={{ gap: theme.space.lg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
          {personButton(null, draft.taste)}
          {draft.guests.map((candidate) => personButton(candidate.name, candidate.taste))}
          <IconButton icon="addPerson" label="飲んだ人を追加" disabled={busy} onPress={() => { Keyboard.dismiss(); setAdding(true); }} />
        </View>
        <TastePad label={person === null ? '味わい' : `${person}の味わい`} clearable value={taste} saved={savedTaste} onChange={setTaste} disabled={busy} />
      </View>
      <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="総抽出時間" accessibilityValue={{ text: formatClock(brew.durationSec) }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
        <Icon name="duration" />
        <AppText variant="figure">{formatClock(brew.durationSec)}</AppText>
      </View>
      {brew.pours.length > 0 && (
        <View style={{ gap: theme.space.sm }}>
          <AppText variant="overline" tone="textMuted" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ alignSelf: stacked ? 'flex-start' : 'flex-end', width: stacked ? undefined : theme.size.pourWater }}>累計湯量</AppText>
          {brew.pours.map((pour, index) => {
            const error = check.errors.pour?.index === index ? check.errors.pour : undefined;
            return (
              <StepLine key={index} number={index + 1} start={pour.start} end={pour.end} water={pour.water} label={`${index + 1} 投目`} value={spokenPour(pour)}
                field={
                  <TextField label={`${index + 1} 投目の累計湯量、グラム`} mark={null} value={draft.waters[index]} unit="g" inputMode="decimal"
                    editable={!busy} error={error} errorText={false}
                    onChangeText={(value) => setDraft((current) => ({ ...current, waters: current.waters.map((water, at) => (at === index ? value : water)) }))} />
                } />
            );
          })}
          {check.errors.pour && <IssueText issue={check.errors.pour} />}
        </View>
      )}
      <ConditionsEditor form={draft.conditions} onChange={(conditions) => setDraft((current) => ({ ...current, conditions }))} disabled={busy} />
      <TextField label="メモ" value={draft.notes} multiline editable={!busy}
        onChangeText={(notes) => setDraft((current) => ({ ...current, notes }))} />
      <GuestSheet
        open={adding}
        guests={draft.guests}
        pastNames={pastNames}
        onClose={() => setAdding(false)}
        onAdd={(name) => {
          setDraft((current) => ({ ...current, guests: [...current.guests, { name, taste: null }] }));
          setPerson(name);
          setAdding(false);
        }}
      />
    </Screen>
  );
}
