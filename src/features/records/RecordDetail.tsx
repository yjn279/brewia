import { useEffect, useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { router, Stack, useNavigation } from 'expo-router';
import { Button, ConditionCells, Header, IconButton, NumberCell, PourTable, Screen, useConfirmDiscard } from '@/components';
import { confirm as ask, failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { deleteBrew, updateBrew } from '@/db';
import type { Bean, Brew, Person } from '@/domain/types';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { dialStarts } from '@/logic/dial';
import { useTheme } from '@/theme';
import type { RecordEntry } from './model';
import { TastingPart, useTasting } from './Tasting';

// 1 つの抽出の記録。いつでも書ける 1 つの画面で、書き換えがあるときだけ出る「確定」でまとめて保存し、開いたもとの画面に戻る。
// 上から、豆、味わいの部分（飲んだ人、図、メモ）、総抽出時間と条件、投目。数字と味わいの部分は、タイマーの画面と同じ部品で描く。
// added は、記録の一覧の「追加」で足したばかりの記録。「確定」を初めから出し、「確定」を押さずに戻ると記録を消す。招待を出していれば、渡した相手がいるので残す。
export function RecordDetail({ entry, beans: initialBeans, brews, people, added }: { entry: RecordEntry; beans: Bean[]; brews: Brew[]; people: Person[]; added: boolean }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const [beans, setBeans] = useState(initialBeans);
  const tasting = useTasting(entry.brew, people);
  const { brew, draft, setDraft, setNumber, setPour, check, busy, begin, end } = tasting;
  const bean = draft.beanId === null ? null : beans.find((candidate) => candidate.id === draft.beanId);
  if (bean === undefined) throw new Error('抽出に対応する豆が見つかりません。');
  const allowLeave = useConfirmDiscard(check.changed);
  // settled は、確定か削除を終えて、戻るときに消すものがないこと。
  const settled = useRef(!added);
  const leave = () => { settled.current = true; allowLeave(); router.back(); };
  useEffect(() => { if (brew.invites.length > 0) settled.current = true; }, [brew]);
  // 一覧は、画面が取り除かれたあとに読み直すので、消したあとの内容になる。後始末は知らせより先に行われるので、聞くのをやめるのを遅らせる。
  useEffect(() => {
    const unsubscribe = navigation.addListener('removed', () => {
      if (settled.current) return;
      deleteBrew(entry.brew.id).catch((cause: unknown) => failed('追加をやめられませんでした', '記録の一覧から開いて、削除してください。', cause));
    });
    return () => queueMicrotask(unsubscribe);
  }, [navigation, entry]);

  async function confirm() {
    if (check.edit === null || !begin()) return;
    Keyboard.dismiss();
    try {
      await updateBrew(brew.id, check.edit);
    } catch (cause) {
      failed('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', cause);
      end();
      return;
    }
    succeeded('保存しました');
    leave();
  }

  async function remove() {
    if (!begin()) return;
    try {
      await deleteBrew(brew.id);
    } catch (cause) {
      failed('削除できませんでした', 'もう一度削除してください。', cause);
      end();
      return;
    }
    leave();
  }

  const confirmDelete = () => ask({
    title: 'この抽出の記録を削除しますか？',
    message: `${entry.spokenDate}の${entry.bean ? `「${entry.bean.name}」の` : ''}記録を削除します。元に戻すことはできません。`,
    action: '削除する',
    onConfirm: () => { void remove(); },
  });

  return (
    <Screen footerIdle={!added && !check.changed} footer={
      <Button label="確定" accessibilityHint="保存して戻ります" busy={busy} disabled={(!added && !check.changed) || check.edit === null} onPress={() => { void confirm(); }} />
    } header={
      <Header title={`${entry.date} ${entry.time}`} spoken={entry.spokenDate} busy={busy} onBack={() => router.back()}>
        <IconButton icon="delete" label="この抽出の記録を削除" busy={busy} onPress={confirmDelete} />
      </Header>
    }>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <View style={{ gap: theme.space.xl }}>
        <BeanChooser bean={bean} beans={beans} brews={brews} disabled={busy} onChoose={(chosen, all) => {
          setBeans(all);
          setDraft((current) => ({ ...current, beanId: chosen?.id ?? null }));
        }} />
        <TastingPart tasting={tasting} bean={bean} />
        <View style={{ gap: theme.space.md }}>
          <ConditionCells conditions={draft} onChange={setNumber} disabled={busy}>
            <NumberCell kind="duration" label="総抽出時間" name="総抽出時間" value={draft.durationSec} start={dialStarts.duration}
              onChange={(value) => setNumber('durationSec', value)} disabled={busy} />
          </ConditionCells>
          {draft.pours.length > 0 && <PourTable pours={draft.pours} waterWeight={draft.waterWeight} issue={check.issue} onChange={setPour} disabled={busy} />}
        </View>
      </View>
    </Screen>
  );
}
