import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, View } from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import GuideStorage from 'expo-sqlite/kv-store';
import { AppText, BackBar, Button, CellGroup, Icon, IconButton, ListRow, Loading, Screen, TasteHistory, TasteHistoryMark, TextField } from '@/components';
import { describeHistory } from '@/components/taste';
import { clearAll, deletePerson, listBeans, listBrews, listPeople, loadTimerSession, renamePerson } from '@/db';
import { personLabel, personOf, sameNameIssue, SELF_ID } from '@/domain/people';
import type { Person } from '@/domain/types';
import { clearGuideDone } from '@/features/guide/done';
import { useTheme } from '@/theme';

// data は、すべてのデータの消去で消えるものの言い表し。
type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; people: Person[]; data: string[] };

// 自分か、一緒に飲む人 1 人の画面。名前と、これまでの味わいを出す。
// 自分の画面には、一緒に飲む人の一覧、使い方、すべてのデータの消去を続け、ほかの人の画面には、上端に削除のごみ箱を置く。
export function PersonScreen({ id }: { id: number }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // 表示されるたびに読み直す。読み直しのあいだは、前の内容を出したままにする。
  const load = useCallback(async () => {
    try {
      const [people, beans, brews, session] = await Promise.all([listPeople(), listBeans(), listBrews(), loadTimerSession()]);
      const data = [
        beans.length > 0 && `豆 ${beans.length} 件`, brews.length > 0 && `記録 ${brews.length} 件`, session !== null && '計測中の状態',
        people.length > 1 && `一緒に飲む人 ${people.length - 1} 人`, personOf(people, SELF_ID).name !== '' && '自分の名前',
      ].filter((item) => item !== false);
      personOf(people, id);
      setState({ status: 'ready', people, data });
    } catch (cause) {
      console.error('人を読み込めませんでした。', cause);
      setState({ status: 'error' });
    }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (state.status === 'ready') return <PersonDetail id={id} people={state.people} data={state.data} onChanged={load} />;
  return (
    <Screen>
      <BackBar onBack={() => router.back()} />
      {state.status === 'loading' ? <Loading /> : <>
        <AppText tone="danger" accessibilityRole="alert">人を読み込めませんでした。もう一度読み込んでください。</AppText>
        <Button label="もう一度読み込む" tone="surface" onPress={() => { void load(); }} />
      </>}
    </Screen>
  );
}

function PersonDetail({ id, people, data, onChanged }: { id: number; people: Person[]; data: string[]; onChanged: () => Promise<void> }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const person = personOf(people, id);
  const others = people.filter((candidate) => candidate.id !== id);
  const self = id === SELF_ID;
  const [operation, setOperation] = useState<'delete' | 'clear' | null>(null);
  const busy = operation !== null;

  // 人の削除か、すべてのデータの消去。消せたら done を行い、消せなければそのことを知らせる。
  async function remove(next: 'delete' | 'clear', work: () => Promise<void>, done: () => void | Promise<void>, failure: [title: string, message: string]) {
    if (busy) return;
    setOperation(next);
    try {
      await work();
      await done();
    } catch (cause) {
      console.error(`${failure[0]}。`, cause);
      Alert.alert(...failure, [{ text: '閉じる' }], { userInterfaceStyle: theme.scheme });
    } finally {
      setOperation(null);
    }
  }

  function confirmDelete() {
    Keyboard.dismiss();
    Alert.alert(`${person.name}を削除しますか？`, `${person.name}の味わいとメモも消えます。抽出の記録は残ります。`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { void remove('delete', () => deletePerson(id), () => router.back(), ['削除できませんでした', 'もう一度削除してください。']); } },
    ], { userInterfaceStyle: theme.scheme });
  }

  function confirmClear() {
    Keyboard.dismiss();
    Alert.alert('すべてのデータを消去しますか？', `${data.join('、')}を消去します。元に戻すことはできません。`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '消去する', style: 'destructive', onPress: () => { void remove('clear', clear, onChanged, ['消去できませんでした', 'データはそのままです。もう一度消去してください。']); } },
    ], { userInterfaceStyle: theme.scheme });
  }

  // 案内を終えた印を先に消す。印だけが消えても、豆か記録が残っていれば案内は出ない。
  async function clear() {
    await clearGuideDone(GuideStorage);
    await clearAll();
  }

  const lead = { width: theme.size.glyphColumn - theme.space.sm };
  // 主ボタンがないので、本文を画面の下端まで送る。
  return (
    <Screen edges={['top', 'left', 'right']} contentStyle={{ paddingBottom: insets.bottom + theme.space.lg }}>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <BackBar disabled={busy} onBack={() => router.back()} action={self ? undefined : <IconButton icon="delete" label={`${person.name}を削除`} disabled={busy} onPress={confirmDelete} />}>
        {self && <AppText tone="textMuted" accessibilityRole="header">自分</AppText>}
      </BackBar>
      <View style={{ gap: theme.space.xl }}>
        <NameField key={person.name} person={person} others={others} disabled={busy} onRenamed={onChanged} />
        <View style={{ gap: theme.space.md }}>
          <AppText variant="caption" tone="textMuted" accessibilityElementsHidden>これまでの味わい</AppText>
          <TasteHistory counts={person.counts} />
        </View>
        {self && others.length > 0 && (
          <View style={{ gap: theme.space.sm }}>
            <AppText variant="caption" tone="textMuted" accessibilityRole="header">一緒に飲む人</AppText>
            <View>
              {others.map((other) => (
                <ListRow key={other.id} title={other.name} leading={<View style={lead}><TasteHistoryMark counts={other.counts} /></View>}
                  accessibilityValue={describeHistory(other.counts)} onPress={() => router.push({ pathname: '/people/[id]', params: { id: other.id } })} />
              ))}
            </View>
          </View>
        )}
        {self && (
          <View style={{ gap: theme.space.sm }}>
            <ListRow title="使い方" leading={<View style={lead}><View style={{ width: theme.tasteHistoryMark.side, alignItems: 'center' }}><Icon name="help" /></View></View>} onPress={() => router.push('/guide')} />
            {data.length > 0 && <Button label="すべてのデータを消去" tone="danger" size="small" busy={operation === 'clear'} onPress={confirmClear} />}
          </View>
        )}
      </View>
    </Screen>
  );
}

// 名前の欄。入力を終えたときか、画面を離れるときに保存し、すべての記録の名前が変わる。
// 空の名前（自分のほか）と、ほかの人と同じ名前は保存せず、元の名前に戻す。保存できなければ、打った文字を残して知らせる。
export function NameField({ person, others, disabled, onRenamed }: { person: Person; others: Person[]; disabled: boolean; onRenamed: () => Promise<void> }) {
  const theme = useTheme();
  const [name, setName] = useState(person.name);
  // 保存した（保存している）名前。欄の外を押して画面を離れたときに、同じ名前を続けて保存しない。
  const saved = useRef(person.name);
  // 自分の名前を空にすると「自分」と出るので、「自分」という人がいれば空にもできない。ほかの人の空の名前は、誤りにせず元に戻す。
  const issue = person.id === SELF_ID || name.trim() !== '' ? sameNameIssue(others, personLabel({ name: name.trim() })) : null;

  async function save() {
    const next = name.trim();
    const before = saved.current;
    if (next === before || issue !== null || (next === '' && person.id !== SELF_ID)) {
      setName(before);
      return;
    }
    saved.current = next;
    try {
      await renamePerson(person.id, next);
    } catch (cause) {
      saved.current = before;
      console.error('名前を保存できませんでした。', cause);
      Alert.alert('名前を保存できませんでした', 'もう一度名前を決めてください。', [{ text: '閉じる' }], { userInterfaceStyle: theme.scheme });
      return;
    }
    Haptics.selectionAsync().catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
    await onRenamed();
  }
  const latest = useRef(save);
  useEffect(() => { latest.current = save; });
  useFocusEffect(useCallback(() => () => { void latest.current(); }, []));

  return (
    <CellGroup>
      <TextField label="名前" value={name} onChangeText={setName} returnKeyType="done" editable={!disabled} error={issue ?? undefined} onBlur={() => { void save(); }} />
    </CellGroup>
  );
}
