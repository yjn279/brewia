import { useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Keyboard, View, useWindowDimensions } from 'react-native';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import SelfNameStorage from 'expo-sqlite/kv-store';
import { AppText, BeanChooser, Button, ConditionsEditor, FormGroup, Icon, IconButton, IssueText, Screen, StepLine, TastePad, TextField, useConfirmDiscard } from '@/components';
import { describeTaste } from '@/components/taste';
import { deleteBrew, updateBrew } from '@/db';
import type { Bean, Taste } from '@/domain/types';
import { useTheme } from '@/theme';
import { NameSheet } from './NameSheet';
import { checkRecord, durationText, guestNameIssue, recordDraft, selfNameIssue, spokenDuration, spokenPour, type RecordDraft, type RecordEntry } from './model';
import { selfLabel, writeSelfName } from './selfName';

// 1 つの抽出の記録。いつでも書ける 1 つの画面で、書き換えは「確定」でまとめて保存し、開いたもとの画面に戻る。
// 上から、戻る・豆・削除と日時、飲んだ人と味わいの図。その下に面で囲んだ 3 つのまとまり、条件（総抽出時間と 4 欄）、投目と累計湯量、メモ。
// 自分の名前は、選んでいる自分をもう一度押して変え、「確定」を待たずに端末に置く。
export function RecordDetail({ entry, beans, guestNames, selfName: savedSelfName }: { entry: RecordEntry; beans: Bean[]; guestNames: string[]; selfName: string | null }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const [draft, setDraft] = useState<RecordDraft>(() => recordDraft(entry.brew));
  // person は図に出している人。null は自分、文字はゲストの名前。
  const [person, setPerson] = useState<string | null>(null);
  const [selfName, setSelfName] = useState(savedSelfName);
  // sheet は開いている名前の面。guest はゲストを足す面、self は自分の名前を変える面。
  const [sheet, setSheet] = useState<'guest' | 'self' | null>(null);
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
  const allowLeave = useConfirmDiscard(check.changed);
  const savedTaste = person === null ? brew.taste : brew.guests.find((candidate) => candidate.name === person)?.taste ?? null;
  const setTaste = (value: Taste | null) => setDraft((current) => person === null
    ? { ...current, taste: value }
    : { ...current, guests: current.guests.map((candidate) => (candidate.name === person ? { ...candidate, taste: value } : candidate)) });

  async function confirm() {
    const edit = check.edit;
    if (busyRef.current || !check.changed || edit === null) return;
    busyRef.current = true;
    setOperation('save');
    Keyboard.dismiss();
    try {
      await updateBrew(brew.id, edit);
    } catch (cause) {
      console.error('抽出の記録を保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', [{ text: '閉じる' }]);
      busyRef.current = false;
      setOperation(null);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
    AccessibilityInfo.announceForAccessibility('保存しました');
    allowLeave();
    router.back();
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
    allowLeave();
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

  async function rename(input: string) {
    try {
      setSelfName(await writeSelfName(SelfNameStorage, input));
    } catch (cause) {
      console.error('自分の名前を保存できませんでした。', cause);
      Alert.alert('名前を保存できませんでした', 'もう一度名前を決めてください。', [{ text: '閉じる' }]);
      return;
    }
    setSheet(null);
  }

  const personButton = (name: string | null, value: Taste | null) => (
    <Button
      key={name ?? ''}
      label={name ?? selfLabel(selfName)}
      selected={person === name}
      accessibilityValue={describeTaste(value)}
      accessibilityHint={name === null ? '選んでいるときに押すと、名前を変えられます' : undefined}
      disabled={busy}
      onPress={() => {
        if (name === null && person === null) {
          Keyboard.dismiss();
          setSheet('self');
        } else setPerson(name);
      }}
    />
  );

  return (
    <Screen footer={
      <Button label="確定" accessibilityHint="書き換えを保存して戻ります" busy={operation === 'save'} disabled={busy || !check.changed || check.edit === null} onPress={() => { void confirm(); }} />
    }>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <View style={{ gap: theme.space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -theme.space.sm }}>
          <IconButton icon="back" label="戻る" disabled={busy} onPress={() => router.back()} />
          <BeanChooser bean={bean} beans={beans} disabled={busy} onChoose={(chosen) => setDraft((current) => ({ ...current, beanId: chosen?.id ?? null }))} />
          <IconButton icon="delete" label="この抽出の記録を削除" tone="danger" disabled={busy} onPress={confirmDelete} />
        </View>
        <AppText variant="caption" tone="textMuted" accessibilityLabel={entry.spokenDate} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{entry.date}</AppText>
      </View>
      <View style={{ gap: theme.space.lg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
          {personButton(null, draft.taste)}
          {draft.guests.map((candidate) => personButton(candidate.name, candidate.taste))}
          <IconButton icon="addPerson" label="飲んだ人を追加" disabled={busy} onPress={() => { Keyboard.dismiss(); setSheet('guest'); }} />
        </View>
        <TastePad label={person === null ? '味わい' : `${person}の味わい`} value={taste} saved={savedTaste} onChange={setTaste} disabled={busy} />
      </View>
      <FormGroup>
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="総抽出時間" accessibilityValue={{ text: spokenDuration(brew.durationSec) }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
          <Icon name="duration" />
          <AppText variant="figure">{durationText(brew.durationSec)}</AppText>
        </View>
        <ConditionsEditor form={draft.conditions} onChange={(conditions) => setDraft((current) => ({ ...current, conditions }))} disabled={busy} />
      </FormGroup>
      {brew.pours.length > 0 && (
        <FormGroup>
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
        </FormGroup>
      )}
      <FormGroup>
        <TextField label="メモ" value={draft.notes} multiline editable={!busy}
          onChangeText={(notes) => setDraft((current) => ({ ...current, notes }))} />
      </FormGroup>
      <NameSheet
        open={sheet === 'guest'}
        initialName=""
        pastNames={guestNames}
        submitLabel="追加"
        issueOf={(name) => guestNameIssue(draft.guests, selfLabel(selfName), name)}
        onClose={() => setSheet(null)}
        onSubmit={(name) => {
          setDraft((current) => ({ ...current, guests: [...current.guests, { name, taste: null }] }));
          setPerson(name);
          setSheet(null);
        }}
      />
      <NameSheet
        open={sheet === 'self'}
        initialName={selfName ?? ''}
        pastNames={[]}
        submitLabel="決定"
        issueOf={(name) => selfNameIssue(draft.guests, name)}
        onClose={() => setSheet(null)}
        onSubmit={(name) => { void rename(name); }}
      />
    </Screen>
  );
}
