import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Blank, Button, Header, Screen } from '@/components';
import { failed } from '@/components/dialog';
import { useHoldImport } from '@/components/imports';
import { discardBrew, listBeans, listBrews, listPeople, listPresets } from '@/db';
import type { Bean, Brew, Person, Preset } from '@/domain/types';
import { forgetAdded, isAdded } from '@/features/records/added';
import { RecordDetail } from '@/features/records/RecordDetail';
import { parseRecordId, recordEntry, type RecordEntry } from '@/features/records/model';

type LoadState = { status: 'loading' | 'missing' | 'error' } | { status: 'ready'; entry: RecordEntry; beans: Bean[]; brews: Brew[]; people: Person[]; presets: Preset[] };

// 記録の画面。一覧の「追加」で足したばかりの記録（added）は、「確定」を押さずに戻ると消す（招待を渡した相手がいれば残す）。読み込みの途中や、読み込めなかった画面から戻っても同じ。
export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const navigation = useNavigation();
  const [attempt, setAttempt] = useState(0);
  const [added] = useState(() => isAdded(Number(id)));
  useEffect(forgetAdded, []);
  useHoldImport(true);
  // 戻るときに消すものがないこと。
  const settled = useRef(!added);
  // 一覧は、画面が取り除かれたあとに読み直すので、消したあとの内容になる。後始末は知らせより先に行われるので、聞くのをやめるのを遅らせる。
  useEffect(() => {
    const unsubscribe = navigation.addListener('removed', () => {
      if (settled.current) return;
      discardBrew(Number(id)).catch((cause: unknown) => failed('追加をやめられませんでした', '記録の一覧から開いて、削除してください。', cause));
    });
    return () => queueMicrotask(unsubscribe);
  }, [navigation, id]);
  return <RecordLoader key={`${JSON.stringify(id)}:${attempt}`} id={id} added={added} onSettled={() => { settled.current = true; }} onRetry={() => setAttempt((value) => value + 1)} />;
}

function RecordLoader({ id, added, onSettled, onRetry }: { id: string | string[] | undefined; added: boolean; onSettled: () => void; onRetry: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const brewId = parseRecordId(id);
        const [brews, beans, people, presets] = await Promise.all([listBrews(), listBeans(), listPeople(), listPresets()]);
        const brew = brews.find((candidate) => candidate.id === brewId);
        if (!brew) {
          if (active) setState({ status: 'missing' });
          return;
        }
        const bean = brew.beanId === null ? null : beans.find((candidate) => candidate.id === brew.beanId);
        if (bean === undefined) throw new Error('抽出に対応する豆が見つかりません。');
        const entry = recordEntry(brew, bean);
        if (active) setState({ status: 'ready', entry, beans, brews, people, presets });
      } catch (cause) {
        console.error('抽出の記録を読み込めませんでした。', cause);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (state.status === 'ready') return <RecordDetail entry={state.entry} beans={state.beans} brews={state.brews} people={state.people} presets={state.presets} added={added} onSettled={onSettled} />;
  const message = { loading: undefined, missing: 'この記録は見つかりません。', error: '記録を読み込めませんでした。' }[state.status];
  return (
    <Screen header={<Header title="記録" onBack={() => router.back()} />} footer={state.status === 'error' && <Button label="もう一度読み込む" onPress={onRetry} />}>
      <Blank message={message} />
    </Screen>
  );
}
