import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, Keyboard, Share, View, useWindowDimensions } from 'react-native';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import SelfNameStorage from 'expo-sqlite/kv-store';
import { AppText, BeanChooser, Button, ConditionsEditor, FormGroup, Icon, IconButton, IssueText, Screen, StepLine, TastePad, TextField, useConfirmDiscard, useTextScale } from '@/components';
import { describeTaste } from '@/components/taste';
import { deleteBrew, receiveGuest, shareGuest, updateBrew } from '@/db';
import type { Bean, Brew, Guest, Taste } from '@/domain/types';
import { useTheme } from '@/theme';
import { NameSheet } from './NameSheet';
import { checkRecord, durationText, guestNameIssue, recordDraft, selfNameIssue, spokenDuration, spokenPour, withSavedGuests, type RecordDraft, type RecordEntry } from './model';
import { selfLabel, writeSelfName } from './selfName';
import { guestState, issueShare, receiveShares, type GuestState, type IssuedShare } from './share';

// 1 つの抽出の記録。いつでも書ける 1 つの画面で、書き換えは「確定」でまとめて保存し、開いたもとの画面に戻る。
// 上から、戻る・豆・削除と日時、飲んだ人と味わいの図。その下に面で囲んだ 3 つのまとまり、条件（総抽出時間と 4 欄）、投目と累計湯量、メモ。
// 自分の名前は、選んでいる自分をもう一度押して変え、「確定」を待たずに端末に置く。
// ゲストに味わいの入力を頼む（共有の印）と、届いた味わいの取り込みは、「確定」を待たずにそのゲスト 1 人分だけを保存する。
// 取り込みは画面を開いたときと前面に戻ったときに行い、入力待ちのゲストがいなければ通信しない。
export function RecordDetail({ entry, beans, guestNames, selfName: savedSelfName }: { entry: RecordEntry; beans: Bean[]; guestNames: string[]; selfName: string | null }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const figureScale = useTextScale('figure');
  const [draft, setDraft] = useState<RecordDraft>(() => recordDraft(entry.brew));
  // person は図に出している人。null は自分、文字はゲストの名前。
  const [person, setPerson] = useState<string | null>(null);
  const [selfName, setSelfName] = useState(savedSelfName);
  // sheet は開いている名前の面。guest はゲストを足す面、self は自分の名前を変える面。
  const [sheet, setSheet] = useState<'guest' | 'self' | null>(null);
  const [operation, setOperation] = useState<'save' | 'delete' | 'share' | null>(null);
  const busyRef = useRef(false);
  const busy = operation !== null;
  // brew は保存済みの抽出。1 人分の保存のたびに保存後の抽出に置き換える。now は入力待ちと期限切れを分ける時刻。
  const [brew, setBrew] = useState(entry.brew);
  const brewRef = useRef(entry.brew);
  const [now, setNow] = useState(Date.now);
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

  const applySaved = useCallback((after: Brew) => {
    const before = brewRef.current;
    brewRef.current = after;
    setBrew(after);
    setDraft((current) => withSavedGuests(current, before, after));
  }, []);

  useEffect(() => {
    let mounted = true;
    let receiving = false;
    async function receive(at: number) {
      if (receiving) return;
      receiving = true;
      const before = brewRef.current;
      try {
        const after = await receiveShares(before, at, fetch, receiveGuest);
        if (mounted && after !== before) applySaved(after);
      } finally {
        receiving = false;
      }
    }
    void receive(Date.now());
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      const at = Date.now();
      setNow(at);
      void receive(at);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [applySaved]);

  // 受け渡し口を発行し、そのゲストに付けて保存してから、iPhone の共有の画面で入力の URL を送る。
  async function share(name: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setOperation('share');
    Keyboard.dismiss();
    let issued: IssuedShare;
    try {
      issued = await issueShare(fetch);
      applySaved(await shareGuest(brewRef.current.id, name, { id: issued.id, key: issued.key, expiresAt: issued.expiresAt }));
    } catch (cause) {
      console.error('味わいの入力を頼めませんでした。', cause);
      Alert.alert('入力を頼めませんでした', '記録はそのままです。もう一度押してください。', [{ text: '閉じる' }]);
      return;
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
    try {
      await Share.share({ url: issued.url });
    } catch (cause) {
      console.error('共有の画面を開けませんでした。', cause);
      Alert.alert('共有の画面を開けませんでした', 'もう一度押してください。', [{ text: '閉じる' }]);
    }
  }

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

  // 共有の印を出すゲスト。味わいを選んでいず、保存していない人か、入力を頼んだ（待ち・期限切れの）人。
  const shareable = (candidate: Guest) => candidate.taste === null
    && (candidate.share !== undefined || !brew.guests.some((saved) => saved.name === candidate.name.trim()));

  // state は、味わいを選んでいないゲストの入力待ち・期限切れ。味わいがあれば普通の見た目にする。
  const personButton = (name: string | null, value: Taste | null, state: GuestState = 'plain') => (
    <Button
      key={name ?? ''}
      label={name ?? selfLabel(selfName)}
      selected={person === name}
      icon={state === 'plain' ? undefined : state}
      faded={state === 'expired'}
      accessibilityValue={state === 'waiting' ? '入力待ち' : state === 'expired' ? '期限切れ' : describeTaste(value)}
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
          {draft.guests.map((candidate) => (
            <View key={candidate.name} style={{ flexDirection: 'row', alignItems: 'center' }}>
              {personButton(candidate.name, candidate.taste, candidate.taste === null ? guestState(candidate, now) : 'plain')}
              {shareable(candidate) && (
                <IconButton icon="share" label={`${candidate.name}に味わいの入力を頼む`} disabled={busy} onPress={() => { void share(candidate.name); }} />
              )}
            </View>
          ))}
          <IconButton icon="addPerson" label="飲んだ人を追加" disabled={busy} onPress={() => { Keyboard.dismiss(); setSheet('guest'); }} />
        </View>
        <TastePad label={person === null ? '味わい' : `${person}の味わい`} value={taste} saved={savedTaste} onChange={setTaste} disabled={busy} />
      </View>
      <FormGroup>
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="総抽出時間" accessibilityValue={{ text: spokenDuration(brew.durationSec) }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
          <Icon name="duration" scale={figureScale} />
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
        {guest?.notes !== undefined && (
          <TextField label={`${guest.name}のメモ`} value={guest.notes} multiline editable={false} onChangeText={() => {}} />
        )}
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
