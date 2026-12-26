import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Blank, Button, CellGroup, Header, IconButton, Screen } from '@/components';
import { confirm, failed } from '@/components/dialog';
import { onImported } from '@/components/imports';
import { deletePerson, listPeople } from '@/db';
import { personOf } from '@/domain/people';
import type { Person } from '@/domain/types';
import { useTheme } from '@/theme';
import { PersonName, PersonTastes } from './PersonPart';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; people: Person[] };

// ゲスト 1 人の画面。名前と、これまでの味わいを出す。上端の行に、削除のごみ箱を置く。
export function PersonScreen({ id }: { id: number }) {
  const theme = useTheme();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [busy, setBusy] = useState(false);

  // 表示されるたびと、同期で届いた記録を取り込むたびに読み直す。読み直しのあいだは、前の内容を出したままにする。
  const load = useCallback(async () => {
    try {
      const people = await listPeople();
      personOf(people, id);
      setState({ status: 'ready', people });
    } catch (cause) {
      console.error('ゲストを読み込めませんでした。', cause);
      setState({ status: 'error' });
    }
  }, [id]);
  useFocusEffect(useCallback(() => {
    void load();
    return onImported(() => { void load(); });
  }, [load]));

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      await deletePerson(id);
      router.back();
    } catch (cause) {
      failed('削除できませんでした', 'もう一度削除してください。', cause);
    } finally {
      setBusy(false);
    }
  }
  const person = state.status === 'ready' ? personOf(state.people, id) : null;
  const confirmRemove = ({ name }: Person) => confirm({
    title: `${name}を削除しますか？`, message: `${name}の味わいとメモも消えます。抽出の記録は残ります。`, action: '削除する', onConfirm: () => { void remove(); },
  });
  const broken = state.status === 'error';

  return (
    <Screen footer={broken && <Button label="もう一度読み込む" onPress={() => { void load(); }} />}
      header={
        <Header title="ゲスト" busy={busy} onBack={() => router.back()}>
          {person && <IconButton icon="delete" label={`${person.name}を削除`} busy={busy} onPress={() => confirmRemove(person)} />}
        </Header>
      }>
      {state.status !== 'ready' ? <Blank message={broken ? 'ゲストを読み込めませんでした。' : undefined} /> : (
        <View style={{ gap: theme.space.xl }}>
          <CellGroup><PersonName id={id} people={state.people} disabled={busy} reload={load} /></CellGroup>
          <PersonTastes counts={personOf(state.people, id).counts} />
        </View>
      )}
    </Screen>
  );
}
