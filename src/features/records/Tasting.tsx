import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { Alert, AppState, Keyboard, Share, View, type HostInstance, type ViewStyle } from 'react-native';
import SelfNameStorage from 'expo-sqlite/kv-store';
import { AppText, Button, CellGroup, TastePad, TextField } from '@/components';
import { describeTaste } from '@/components/taste';
import { receiveGuest, shareGuest } from '@/db';
import type { ConditionField } from '@/components/conditions';
import type { Brew, Guest, Taste } from '@/domain/types';
import type { PourField } from '@/logic/pours';
import { useTheme } from '@/theme';
import { NameSheet } from './NameSheet';
import { brewEdit, checkRecord, guestNameIssue, selfNameIssue, withSaved, type RecordCheck, type RecordDraft } from './model';
import { selfLabel, writeSelfName } from './selfName';
import { guestState, issueShare, receiveShares, type GuestState, type IssuedShare } from './share';

// 1 つの抽出の味わいを書く部分。記録の画面とタイマーの味の評価のページの両方で使う。
// 書いている内容（下書き）と保存済みの抽出を持ち、描くのは「飲んだ人と図」「メモ」「名前の面」の 3 つに分けて、置き場所を使う側が決める。
// 自分の名前は、選んでいる自分をもう一度押して変え、「確定」を待たずに端末に置く。
// ゲストに味わいの入力を頼む（共有の印）と、届いた味わいの取り込みは、「確定」を待たずにそのゲスト 1 人分だけを保存する。
// 取り込みは部分が現れたときと前面に戻ったときに行い、入力待ちのゲストがいなければ通信しない。
// 使う側が保存済みの抽出を読み直して渡し直すと、下書きのうち書き換えていない項目をその内容に合わせる。
// 処理中（共有・保存・削除）は 1 つだけで、begin で始め、end で終える。処理中はどの操作も押せない。

export type Operation = 'save' | 'delete' | 'share';

export type Tasting = {
  // brew は保存済みの抽出。1 人分の保存と、使う側からの読み直しのたびに、新しい抽出に置き換える。
  brew: Brew;
  // 保存した抽出を受け取り、以後の比べの基準にする。下書きのうち書き換えていない項目は、その内容に合わせる。
  applySaved: (after: Brew) => void;
  draft: RecordDraft;
  setDraft: (update: (current: RecordDraft) => RecordDraft) => void;
  // 総抽出時間か条件、投目の 1 つの数字を書き換える。
  setNumber: (field: 'durationSec' | ConditionField, value: number | null) => void;
  setPour: (index: number, field: PourField, value: number | null) => void;
  check: RecordCheck;
  operation: Operation | null;
  busy: boolean;
  // 処理を始める。ほかの処理中なら始めずに false を返す。
  begin: (operation: Operation) => boolean;
  end: () => void;
  share: (name: string) => Promise<void>;
  rename: (input: string) => Promise<void>;
  selfName: string | null;
  // person は図に出している人。null は自分、文字はゲストの名前。
  person: string | null;
  setPerson: (name: string | null) => void;
  guest: Guest | null;
  // sheet は開いている名前の面。guest はゲストを足す面、self は自分の名前を変える面。
  sheet: 'guest' | 'self' | null;
  setSheet: (sheet: 'guest' | 'self' | null) => void;
  // now は入力待ちと期限切れを分ける時刻。
  now: number;
};

export function useTasting(initial: Brew, savedSelfName: string | null): Tasting {
  const [draft, setDraft] = useState<RecordDraft>(() => brewEdit(initial));
  const [person, setPerson] = useState<string | null>(null);
  const [selfName, setSelfName] = useState(savedSelfName);
  const [sheet, setSheet] = useState<'guest' | 'self' | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const busyRef = useRef(false);
  const [brew, setBrew] = useState(initial);
  const brewRef = useRef(initial);
  const [now, setNow] = useState(Date.now);
  const check = checkRecord(brew, draft);
  const found = person === null ? null : draft.guests.find((candidate) => candidate.name === person);
  // 選んでいたゲストが、ほかの画面の確定で取り除かれたときは、自分を選び直す。
  if (found === undefined) setPerson(null);
  const guest = found ?? null;

  const setNumber: Tasting['setNumber'] = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const setPour: Tasting['setPour'] = (index, field, value) => setDraft((current) => ({
    ...current, pours: current.pours.map((pour, at) => (at === index ? { ...pour, [field]: value } : pour)),
  }));

  const begin = useCallback((next: Operation) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setOperation(next);
    return true;
  }, []);
  const end = useCallback(() => {
    busyRef.current = false;
    setOperation(null);
  }, []);

  const applySaved = useCallback((after: Brew) => {
    const before = brewRef.current;
    brewRef.current = after;
    setBrew(after);
    setDraft((current) => withSaved(current, before, after));
  }, []);

  useEffect(() => {
    if (initial !== brewRef.current) applySaved(initial);
  }, [initial, applySaved]);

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
    if (!begin('share')) return;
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
      end();
    }
    try {
      await Share.share({ url: issued.url });
    } catch (cause) {
      console.error('共有の画面を開けませんでした。', cause);
      Alert.alert('共有の画面を開けませんでした', 'もう一度押してください。', [{ text: '閉じる' }]);
    }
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

  return {
    brew, applySaved, draft, setDraft, setNumber, setPour, check, operation, busy: operation !== null, begin, end, share, rename,
    selfName, person, setPerson, guest, sheet, setSheet, now,
  };
}

// 飲んだ人の並び（自分・ゲスト・共有・追加）と、選んでいる人の 3×3 の味わいの図。padRef は図の全体の範囲。
export function TastingPeople({ tasting, padRef }: { tasting: Tasting; padRef?: Ref<HostInstance> }) {
  const theme = useTheme();
  const { brew, draft, setDraft, person, setPerson, selfName, busy, now } = tasting;
  const taste = tasting.guest === null ? draft.taste : tasting.guest.taste;
  const savedTaste = person === null ? brew.taste : brew.guests.find((candidate) => candidate.name === person)?.taste ?? null;
  const setTaste = (value: Taste | null) => setDraft((current) => person === null
    ? { ...current, taste: value }
    : { ...current, guests: current.guests.map((candidate) => (candidate.name === person ? { ...candidate, taste: value } : candidate)) });

  // 共有の印を出すゲスト。味わいを選んでいず、保存していない人か、入力を頼んだ（待ち・期限切れの）人。
  const shareable = (candidate: Guest) => candidate.taste === null
    && (candidate.share !== undefined || !brew.guests.some((saved) => saved.name === candidate.name.trim()));

  // state は、味わいを選んでいないゲストの入力待ち・期限切れ。味わいがあれば普通の見た目にする。
  const personButton = (name: string | null, value: Taste | null, state: GuestState = 'plain', style?: ViewStyle) => (
    <Button
      size="small"
      label={name ?? selfLabel(selfName)}
      selected={person === name}
      tone={person === name ? 'primary' : 'surface'}
      style={style}
      icon={state === 'plain' ? undefined : state}
      faded={state === 'expired'}
      accessibilityValue={state === 'waiting' ? '入力待ち' : state === 'expired' ? '期限切れ' : describeTaste(value)}
      accessibilityHint={name === null ? '選んでいるときに押すと、名前を変えられます' : undefined}
      disabled={busy}
      onPress={() => {
        if (name === null && person === null) {
          Keyboard.dismiss();
          tasting.setSheet('self');
        } else setPerson(name);
      }}
    />
  );

  // 名前と共有のボタンは 1 つの丸い端の面を割ったものにし、割れ目の角だけを小さくする。
  const outer = theme.size.touch / 2;
  const { inner } = theme.radius;
  return (
    <View style={{ gap: theme.space.lg }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
        {personButton(null, draft.taste)}
        {draft.guests.map((candidate) => {
          const shared = shareable(candidate);
          return (
            <View key={candidate.name} style={{ flexDirection: 'row', gap: theme.space.hair }}>
              {personButton(candidate.name, candidate.taste, candidate.taste === null ? guestState(candidate, now) : 'plain',
                shared ? { borderRadius: outer, borderTopRightRadius: inner, borderBottomRightRadius: inner } : undefined)}
              {shared && (
                <Button size="small" tone="surface" icon="share" iconOnly label={`${candidate.name}に味わいの入力を頼む`} disabled={busy}
                  onPress={() => { void tasting.share(candidate.name); }} style={{ borderRadius: outer, borderTopLeftRadius: inner, borderBottomLeftRadius: inner }} />
              )}
            </View>
          );
        })}
        <Button size="small" tone="surface" icon="addPerson" iconOnly label="飲んだ人を追加" disabled={busy} onPress={() => { Keyboard.dismiss(); tasting.setSheet('guest'); }} />
      </View>
      <TastePad ref={padRef} label={person === null ? '味わい' : `${person}の味わい`} value={taste} saved={savedTaste} onChange={setTaste} disabled={busy} />
    </View>
  );
}

// 選んでいるゲストから届いたメモ（読むだけ）と、自分のメモの欄。
export function TastingNotes({ tasting }: { tasting: Tasting }) {
  const theme = useTheme();
  const { guest, draft, setDraft, busy } = tasting;
  return (
    <View style={{ gap: theme.space.lg }}>
      {guest?.notes !== undefined && (
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`${guest.name}のメモ`} accessibilityValue={{ text: guest.notes }}
          style={{ paddingHorizontal: theme.space.lg, gap: theme.space.hair }}>
          <AppText variant="caption" tone="textMuted">{`${guest.name}のメモ`}</AppText>
          <AppText>{guest.notes}</AppText>
        </View>
      )}
      <CellGroup>
        <TextField label="メモ" value={draft.notes} memo editable={!busy} onChangeText={(notes) => setDraft((current) => ({ ...current, notes }))} />
      </CellGroup>
    </View>
  );
}

// ゲストを足す面と、自分の名前を変える面。guestNames は過去に使ったゲストの名前。
export function TastingSheets({ tasting, guestNames }: { tasting: Tasting; guestNames: readonly string[] }) {
  const { draft, setDraft, selfName, sheet, setSheet, setPerson } = tasting;
  return (
    <>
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
        onSubmit={(name) => { void tasting.rename(name); }}
      />
    </>
  );
}
