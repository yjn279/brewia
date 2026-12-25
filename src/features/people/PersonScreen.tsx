import { useCallback, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AppText, Blank, Button, CellGroup, Header, IconButton, ListRow, PolicyRow, Screen, TasteHistory, TasteHistoryMark, TextField, useConfirmDiscard } from '@/components';
import { confirm, failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { onImported, useHoldImport } from '@/components/imports';
import { describeHistory } from '@/components/taste';
import { forgetTips, resetTips } from '@/components/tips';
import { clearAll, deletePerson, listBeans, listBrews, listPeople, listPresets, loadTimerSession, renamePerson } from '@/db';
import { personLabel, personOf, sameNameIssue, SELF_ID } from '@/domain/people';
import type { Person } from '@/domain/types';
import { signOut, useAccount } from '@/features/account/account';
import { AccountCell } from '@/features/account/AccountCell';
import { useTheme } from '@/theme';

// data は、すべてのデータの消去で消えるものの言い表し。
type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; people: Person[]; data: string[] };

const titleOf = (id: number) => (id === SELF_ID ? 'メニュー' : '一緒に飲む人');

// メニュー（自分の画面）か、一緒に飲む人 1 人の画面。名前と、これまでの味わいを出す。名前は、書き換えると出る「確定」で保存する。
// メニューには、名前のすぐ下にログインの欄を置き、一緒に飲む人の一覧、使い方、プライバシーポリシー、すべてのデータの消去を続ける。ほかの人の画面の上端には、削除のごみ箱を置く。
export function PersonScreen({ id }: { id: number }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // 表示されるたびと、同期で届いた記録を取り込むたびに読み直す。読み直しのあいだは、前の内容を出したままにする。
  const load = useCallback(async () => {
    try {
      const [people, beans, brews, presets, session] = await Promise.all([listPeople(), listBeans(), listBrews(), listPresets(), loadTimerSession()]);
      const data = [
        beans.length > 0 && `豆 ${beans.length} 件`, brews.length > 0 && `記録 ${brews.length} 件`, presets.length > 0 && `プリセット ${presets.length} 件`, session !== null && '計測中の状態',
        people.length > 1 && `一緒に飲む人 ${people.length - 1} 人`, personOf(people, SELF_ID).name !== '' && '自分の名前',
      ].filter((item) => item !== false);
      personOf(people, id);
      setState({ status: 'ready', people, data });
    } catch (cause) {
      console.error('人を読み込めませんでした。', cause);
      setState({ status: 'error' });
    }
  }, [id]);
  useFocusEffect(useCallback(() => {
    void load();
    return onImported(() => { void load(); });
  }, [load]));

  if (state.status === 'ready') return <PersonDetail id={id} people={state.people} data={state.data} onCleared={load} />;
  const broken = state.status === 'error';
  return (
    <Screen header={<Header title={titleOf(id)} onBack={() => router.back()} />} footer={broken && <Button label="もう一度読み込む" onPress={() => { void load(); }} />}>
      <Blank message={broken ? '人を読み込めませんでした。' : undefined} />
    </Screen>
  );
}

function PersonDetail({ id, people, data, onCleared }: { id: number; people: Person[]; data: string[]; onCleared: () => Promise<void> }) {
  const theme = useTheme();
  const person = personOf(people, id);
  const others = people.filter((candidate) => candidate.id !== id);
  const self = id === SELF_ID;
  const account = useAccount();
  const [name, setName] = useState(person.name);
  // 名前がこの画面の外で変わったら（すべてのデータの消去、同期）、その名前から書き直す。
  const [saved, setSaved] = useState(person.name);
  if (saved !== person.name) {
    setSaved(person.name);
    setName(person.name);
  }
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== person.name;
  useHoldImport(!self || changed);
  // 空の自分の名前は「自分」と出るので、「自分」という人がいれば空にもできない。ほかの人の空の名前は、誤りではなく未入力。
  const missing = !self && name.trim() === '';
  const issue = missing ? null : sameNameIssue(others, personLabel({ name: name.trim() }));
  const allowLeave = useConfirmDiscard(changed);
  const leave = () => { allowLeave(); router.back(); };

  // 名前の保存、人の削除、すべてのデータの消去。終えたら done を行い、できなければそのことを知らせる。
  async function run(work: () => Promise<void>, done: () => void | Promise<void>, failure: [title: string, message: string]) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      await done();
    } catch (cause) {
      failed(...failure, cause);
    } finally {
      setBusy(false);
    }
  }

  const save = () => {
    Keyboard.dismiss();
    void run(() => renamePerson(id, name.trim()), () => { succeeded('保存しました'); leave(); }, ['名前を保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。']);
  };
  const confirmDelete = () => confirm({
    title: `${person.name}を削除しますか？`, message: `${person.name}の味わいとメモも消えます。抽出の記録は残ります。`, action: '削除する',
    onConfirm: () => { void run(() => deletePerson(id), leave, ['削除できませんでした', 'もう一度削除してください。']); },
  });
  // 吹き出しをもう一度すべて出し、タイマーのタブへ移る。
  const showTips = () => {
    if (busy) return;
    resetTips();
    router.dismissTo('/');
  };
  // 吹き出しの印を先に消す。印だけが消えても、次の読み込みで決め直すだけで、データは失わない。
  const clear = async () => {
    await forgetTips();
    await clearAll();
    await signOut();
  };
  const cleared = data.join('、');
  const confirmClear = () => confirm({
    title: 'すべてのデータを消去しますか？',
    message: account === null ? `${cleared}を消去します。元に戻すことはできません。`
      : `この iPhone から${cleared}を消去し、ログアウトします。サーバーの記録は残り、ログインすると戻ります。${account.unsent > 0 ? `まだ送っていない ${account.unsent} 件は戻りません。` : ''}`,
    action: '消去する',
    onConfirm: () => { void run(clear, () => { setName(''); return onCleared(); }, ['消去できませんでした', 'データはそのままです。もう一度消去してください。']); },
  });

  return (
    <Screen footerIdle={!changed} footer={<Button label="確定" accessibilityHint="名前を保存して戻ります" busy={busy} disabled={missing || issue !== null} onPress={save} />}
      header={
        <Header title={titleOf(id)} busy={busy} onBack={() => router.back()}>
          {!self && <IconButton icon="delete" label={`${person.name}を削除`} busy={busy} onPress={confirmDelete} />}
        </Header>
      }>
      <View style={{ gap: theme.space.xl }}>
        <CellGroup>
          <TextField label={self ? '自分の名前' : '名前'} value={name} onChangeText={setName} returnKeyType="done" required={!self} editable={!busy} error={issue ?? undefined} />
          {self && <AccountCell disabled={busy} />}
        </CellGroup>
        <View style={{ gap: theme.space.sm }}>
          <AppText variant="caption" tone="textMuted" accessibilityElementsHidden>これまでの味わい</AppText>
          <TasteHistory counts={person.counts} />
        </View>
        {self && others.length > 0 && (
          <View style={{ gap: theme.space.sm }}>
            <AppText variant="caption" tone="textMuted" accessibilityRole="header">一緒に飲む人</AppText>
            <View>
              {others.map((other) => (
                <ListRow key={other.id} title={other.name} trailing={<TasteHistoryMark counts={other.counts} />}
                  accessibilityValue={describeHistory(other.counts)} onPress={() => router.push({ pathname: '/people/[id]', params: { id: other.id } })} />
              ))}
            </View>
          </View>
        )}
        {self && (
          <View>
            <ListRow title="使い方" accessibilityHint="操作を教える吹き出しを、もう一度出します" onPress={showTips} />
            <PolicyRow />
          </View>
        )}
        {self && data.length > 0 && <Button label="すべてのデータを消去" tone="danger" size="small" busy={busy} onPress={confirmClear} />}
      </View>
    </Screen>
  );
}
