import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { Animated, AppState, Keyboard, View, type HostInstance } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppText, Button, TasteMap, TextField, Tip } from '@/components';
import type { ConditionField } from '@/components/conditions';
import { failed } from '@/components/dialog';
import { useLoop } from '@/components/Fade';
import { haptic, succeeded } from '@/components/haptic';
import { describeTaste } from '@/components/taste';
import { finishTip } from '@/components/tips';
import { createPerson, deleteInvite, getBrew, listPeople, receiveAnswer, saveInvite } from '@/db';
import { personLabel, personOf, SELF_ID } from '@/domain/people';
import type { Bean, Brew, Invite, Person, Taste } from '@/domain/types';
import type { PourField } from '@/logic/pours';
import { useTheme } from '@/theme';
import { InviteSheet } from './InviteSheet';
import { checkRecord, recordDraft, withSaved, type RecordCheck, type RecordDraft } from './model';
import { issueInvite, isWaiting, liveInvites, receiveInvite, revokeInvite } from './invite';

// 1 つの抽出の味わいを書く部分。記録の画面とタイマーの味わいの画面の両方で使う。
// 書いている内容（下書き）と保存済みの抽出は useTasting が持ち、TastingPart が、飲んだ人の並び・味わいの図・メモを描く。
// 招待を作ることと取り消すこと、招待の回答の取り込みは、「確定」を待たずに保存し、ほかの書きかけには触れない。
// 使う側が保存済みの抽出か人を読み直して渡し直すと、下書きのうち書き換えていない項目をその内容に合わせる。別の抽出を渡すと、その抽出の下書きを始める。
// 処理（保存・削除・人を足す・招待を作る・取り消す）は 1 つだけで、begin で始め、end で終える。処理中はどの操作も押せず、前の画面へも戻れない。

/** 画面が前にあるあいだ、招待の回答を受け取りに行く間隔（ミリ秒）。 */
const RECEIVE_INTERVAL = 10_000;

export type Tasting = {
  // brew は保存済みの抽出、people は名前を引くための全員。
  brew: Brew;
  people: readonly Person[];
  // 保存した抽出を受け取り、以後の比べの基準にする。下書きのうち書き換えていない項目は、その内容に合わせる。
  applySaved: (after: Brew, people?: readonly Person[]) => void;
  draft: RecordDraft;
  setDraft: (update: (current: RecordDraft) => RecordDraft) => void;
  // 一覧 beans にない（消した）豆を外す。選び直しただけの豆は保存済みの豆に戻し、保存済みの豆なら、比べの基準ごと豆なしにする。
  dropMissingBean: (beans: readonly Bean[]) => void;
  // 総抽出時間か条件、投目の 1 つの数字を書き換える。
  setNumber: (field: 'durationSec' | ConditionField, value: number | null) => void;
  setPour: (index: number, field: PourField, value: number | null) => void;
  check: RecordCheck;
  busy: boolean;
  // 処理を始める。ほかの処理中なら始めずに false を返す。
  begin: () => boolean;
  end: () => void;
  // personId は味わいを選んでいる人。
  personId: number;
  setPersonId: (id: number) => void;
  // 名前の人を飲んだ人の並びに加えて（もういればそのまま）選び、その id を返す。いなければ人を足す。足せなければ null を返す。
  addPerson: (name: string) => Promise<number | null>;
  // invites は期限内の招待。
  invites: readonly Invite[];
  // 作れなければ、知らせずに終える（invites に加わらない）。
  createInvite: (personId: number) => Promise<void>;
  // サーバーから消せたときだけ、端末からも消して true を返す。
  cancelInvite: (invite: Invite) => Promise<boolean>;
  receive: () => Promise<void>;
};

// beans は、使う側が豆を読み直すときに渡す、いまの豆の一覧。下書きで選んだ豆が消されていれば、保存済みの豆に戻す。
export function useTasting(initial: Brew, initialPeople: readonly Person[], beans?: readonly Bean[]): Tasting {
  const [draft, setDraft] = useState<RecordDraft>(() => recordDraft(initial));
  const [chosen, setPersonId] = useState(SELF_ID);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [brew, setBrew] = useState(initial);
  const brewRef = useRef(initial);
  const [people, setPeople] = useState(initialPeople);
  const peopleRef = useRef(initialPeople);
  const [invites, setInvites] = useState(() => liveInvites(initial, Date.now()));
  const front = useRef(false);
  const receiving = useRef(false);
  // 選んでいた人が、ほかの画面で取り除かれたか消されたときは、自分を選ぶ。
  const personId = draft.tastes.some((item) => item.personId === chosen) ? chosen : SELF_ID;

  const setNumber: Tasting['setNumber'] = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const setPour: Tasting['setPour'] = (index, field, value) => setDraft((current) => ({
    ...current, pours: current.pours.map((pour, at) => (at === index ? { ...pour, [field]: value } : pour)),
  }));

  const begin = useCallback(() => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    return true;
  }, []);
  const end = useCallback(() => {
    busyRef.current = false;
    setBusy(false);
  }, []);

  const applySaved = useCallback((after: Brew, nextPeople: readonly Person[] = peopleRef.current) => {
    const before = brewRef.current;
    brewRef.current = after;
    peopleRef.current = nextPeople;
    setBrew(after);
    setPeople(nextPeople);
    setInvites(liveInvites(after, Date.now()));
    setDraft((current) => {
      const next = before.id === after.id ? withSaved(current, before, after) : recordDraft(after);
      return { ...next, tastes: next.tastes.filter((item) => nextPeople.some((person) => person.id === item.personId)) };
    });
  }, []);

  const dropMissingBean = (left: readonly Bean[]) => {
    const missing = (id: number | null) => id !== null && !left.some((bean) => bean.id === id);
    const saved = brewRef.current;
    setDraft((current) => (missing(current.beanId) ? { ...current, beanId: saved.beanId } : current));
    if (missing(saved.beanId)) applySaved({ ...saved, beanId: null });
  };

  const given = useRef({ initial, initialPeople });
  useEffect(() => {
    if (initial === given.current.initial && initialPeople === given.current.initialPeople) return;
    given.current = { initial, initialPeople };
    applySaved(initial, initialPeople);
    setDraft((current) => (!beans || current.beanId === null || beans.some(({ id }) => id === current.beanId) ? current : { ...current, beanId: initial.beanId }));
  }, [initial, initialPeople, beans, applySaved]);

  // 期限内の招待のそれぞれの回答を受け取りに行く。失敗しても何も知らせず、次の機会にまた試す。1 つの失敗は、ほかの招待の受け取りを止めない。
  const receive = useCallback(async () => {
    const before = brewRef.current;
    const live = liveInvites(before, Date.now());
    setInvites(live);
    if (receiving.current) return;
    receiving.current = true;
    try {
      const results = await Promise.allSettled(live.map((invite) => receiveInvite(invite, fetch, receiveAnswer)));
      for (const result of results) if (result.status === 'rejected') console.error('招待の回答を受け取れませんでした。', result.reason);
      const received = live.filter((_, index) => { const result = results[index]; return result.status === 'fulfilled' && result.value; });
      if (received.length === 0) return;
      const [after, nextPeople] = await Promise.all([getBrew(before.id), listPeople()]);
      if (after === null || brewRef.current.id !== before.id) return;
      applySaved(after, nextPeople);
      const written = received.filter(isWaiting);
      if (written.length === 0 || !front.current) return;
      succeeded(`${written.map(({ personId: id }) => personLabel(personOf(nextPeople, id))).join('、')}の味わいが届きました`);
    } catch (cause) {
      console.error('招待の回答を受け取れませんでした。', cause);
    } finally {
      receiving.current = false;
    }
  }, [applySaved]);

  // 画面が前に出たとき、アプリが前面に戻ったとき、画面が前にあるあいだは間隔を空けて受け取りに行く。
  useFocusEffect(useCallback(() => {
    front.current = true;
    void receive();
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') void receive(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void receive(); }, RECEIVE_INTERVAL);
    return () => {
      front.current = false;
      subscription.remove();
      clearInterval(timer);
    };
  }, [receive]));

  async function createInvite(id: number) {
    if (!begin()) return;
    try {
      applySaved(await saveInvite(brewRef.current.id, await issueInvite(id, fetch)));
    } catch (cause) {
      console.error('招待を作れませんでした。', cause);
      return;
    } finally {
      end();
    }
    succeeded('招待を作りました');
  }

  async function cancelInvite(invite: Invite) {
    if (!begin()) return false;
    try {
      await revokeInvite(invite, fetch);
      applySaved(await deleteInvite(brewRef.current.id, invite.id));
    } catch (cause) {
      failed('招待を取り消せませんでした', '通信を確かめて、もう一度押してください。', cause);
      return false;
    } finally {
      end();
    }
    succeeded('招待を取り消しました');
    return true;
  }

  async function addPerson(name: string) {
    if (!begin()) return null;
    try {
      let person = people.find((candidate) => personLabel(candidate) === name);
      if (!person) {
        person = await createPerson(name);
        applySaved(brewRef.current, [...peopleRef.current, person]);
      }
      const { id } = person;
      setDraft((current) => (current.tastes.some((item) => item.personId === id) ? current : { ...current, tastes: [...current.tastes, { personId: id, taste: null }] }));
      setPersonId(id);
      return id;
    } catch (cause) {
      failed('名前を保存できませんでした', 'もう一度名前を決めてください。', cause);
      return null;
    } finally {
      end();
    }
  }

  return {
    brew, people, applySaved, draft, setDraft, dropMissingBean, setNumber, setPour, check: checkRecord(brew, draft), busy, begin, end,
    personId, setPersonId, addPerson, invites, createInvite, cancelInvite, receive,
  };
}

// 招待の回答を待っていて、まだ味わいのない人の名前の右に並び、左から順に濃くなる 3 つの点。selected は、その人を選んでいて茶色の面の上か。
function WaitingDots({ selected }: { selected: boolean }) {
  const { colors, opacity, radius, waiting: { size, gap, low, period, lag } } = useTheme();
  const loop = useLoop(period, true);
  return (
    <View accessibilityElementsHidden style={{ flexDirection: 'row', gap }}>
      {[1, 2, 3].map((order) => {
        // 1 周の中の、薄いところ（start）と濃いところ（半周あと）の時点。はじめと終わりの濃さは、どちらも start までの残りの分。
        const start = order * lag;
        const at = (level: number) => low + (opacity.resting - low) * level;
        return (
          <Animated.View key={order} style={{
            width: size, height: size, borderRadius: radius.full, backgroundColor: selected ? colors.onPrimary : colors.tickMajor,
            opacity: loop ? loop.interpolate({ inputRange: [0, start, start + 0.5, 1], outputRange: [at(2 * start), low, opacity.resting, at(2 * start)] }) : opacity.resting,
          }} />
        );
      })}
    </View>
  );
}

// bean は招待に添える豆。bead は、図の自分の丸の位置を測るための枠。
export function TastingPart({ tasting, bean, bead }: { tasting: Tasting; bean: Bean | null; bead?: Ref<HostInstance> }) {
  return (
    <View style={{ gap: useTheme().space.gap }}>
      <TastingPeople tasting={tasting} bean={bean} bead={bead} />
      <TastingNotes tasting={tasting} />
    </View>
  );
}

// 飲んだ人の並び（自分・ゲスト・人を足すボタン）と、選んでいる人の味わいを選ぶ図。
function TastingPeople({ tasting, bean, bead }: { tasting: Tasting; bean: Bean | null; bead?: Ref<HostInstance> }) {
  const theme = useTheme();
  const { draft, setDraft, people, personId, setPersonId, invites, busy } = tasting;
  const [adding, setAdding] = useState(false);
  // 人を足すアイコンの真ん中の、並びの右端からの長さ。
  const [iconAt, setIconAt] = useState<number | null>(null);
  const measure = useCallback((icon: HostInstance | null) => {
    const row = icon?.parentElement?.getBoundingClientRect();
    if (!icon || !row) return;
    const { x, width } = icon.getBoundingClientRect();
    setIconAt(row.x + row.width - x - width / 2);
  }, []);
  const drinkers = draft.tastes.map((item) => ({ ...item, name: personLabel(personOf(people, item.personId)) }));
  const selected = drinkers.findIndex((drinker) => drinker.personId === personId);
  const setTaste = (taste: Taste | null) => {
    setDraft((current) => ({ ...current, tastes: current.tastes.map((item) => (item.personId === personId ? { ...item, taste } : item)) }));
    if (taste !== null) finishTip('taste');
  };
  return (
    <View style={{ gap: theme.space.gap }}>
      <View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
          {drinkers.map((drinker) => {
            const selected = drinker.personId === personId;
            const waiting = drinker.taste === null && invites.some((invite) => invite.personId === drinker.personId && isWaiting(invite));
            // ボタンは枠に入れて並べる。枠がないと、2 行に折り返したときに、1 行目のボタンが並びの高さまで伸び、2 行目が下の図に隠れる。
            return (
              <View key={drinker.personId} style={{ maxWidth: '100%' }}>
                <Button size="small" label={drinker.name} selected={selected} tone={selected ? 'primary' : 'surface'}
                  mark={waiting && <WaitingDots selected={selected} />} accessibilityValue={`${describeTaste(drinker.taste)}${waiting ? '、招待中' : ''}`}
                  busy={busy} onPress={() => {
                    if (selected) return;
                    setPersonId(drinker.personId);
                    haptic(Haptics.selectionAsync());
                  }} />
              </View>
            );
          })}
          <View ref={measure} collapsable={false}>
            <Button size="small" tone="surface" icon="addPerson" iconOnly label="飲んだ人を追加" busy={busy} onPress={() => { Keyboard.dismiss(); finishTip('people'); setAdding(true); }} />
          </View>
        </View>
        <Tip id={drinkers.length === 1 && iconAt !== null ? 'people' : null} points="up" at={{ right: iconAt ?? 0 }} />
      </View>
      <View>
        <TasteMap people={drinkers} selected={selected} onChange={setTaste} disabled={busy} bead={bead} />
        <Tip id={drinkers[selected].taste === null ? 'taste' : null} points="up" />
      </View>
      <InviteSheet open={adding} tasting={tasting} bean={bean} onClose={() => { setAdding(false); void tasting.receive(); }} />
    </View>
  );
}

// 選んでいる人が招待のページで書いたメモ（読むだけ）と、自分のメモの欄。
function TastingNotes({ tasting }: { tasting: Tasting }) {
  const theme = useTheme();
  const { brew, people, personId, draft, setDraft, busy } = tasting;
  const answered = brew.tastes.find((item) => item.personId === personId)?.notes;
  const label = `${personLabel(personOf(people, personId))}のメモ`;
  return (
    <View style={{ gap: theme.space.sm }}>
      {answered && (
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: answered }}
          style={{ paddingHorizontal: theme.space.face, gap: theme.space.hair }}>
          <AppText variant="caption" tone="textMuted">{label}</AppText>
          <AppText>{answered}</AppText>
        </View>
      )}
      <TextField label="メモ" value={draft.notes} memo editable={!busy} onChangeText={(notes) => setDraft((current) => ({ ...current, notes }))} />
    </View>
  );
}
