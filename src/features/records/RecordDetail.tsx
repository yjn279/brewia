import { useState } from 'react';
import { AccessibilityInfo, Alert, Keyboard, View } from 'react-native';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppText, BackBar, Button, ConditionCells, IconButton, NumberCell, PourTable, Screen, useConfirmDiscard } from '@/components';
import { deleteBrew, updateBrew } from '@/db';
import type { Bean, Person } from '@/domain/types';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { dialStarts } from '@/logic/dial';
import { useTheme } from '@/theme';
import type { RecordEntry } from './model';
import { TastingNotes, TastingPeople, useTasting } from './Tasting';

// 1 つの抽出の記録。いつでも書ける 1 つの画面で、書き換えは「確定」でまとめて保存し、開いたもとの画面に戻る。
// 上から、戻る・日時・削除、豆、飲んだ人と味わいの図、総抽出時間と条件、投目、メモ。数字と味わいの部分は、タイマーの画面と同じ部品で描く。
export function RecordDetail({ entry, beans: initialBeans, people }: { entry: RecordEntry; beans: Bean[]; people: Person[] }) {
  const theme = useTheme();
  const [beans, setBeans] = useState(initialBeans);
  const tasting = useTasting(entry.brew, people);
  const { brew, draft, setDraft, setNumber, setPour, check, operation, busy, begin, end } = tasting;
  const bean = draft.beanId === null ? null : beans.find((candidate) => candidate.id === draft.beanId);
  if (bean === undefined) throw new Error('抽出に対応する豆が見つかりません。');
  const allowLeave = useConfirmDiscard(check.changed);

  async function confirm() {
    const edit = check.edit;
    if (!check.changed || edit === null || !begin('save')) return;
    Keyboard.dismiss();
    try {
      await updateBrew(brew.id, edit);
    } catch (cause) {
      console.error('抽出の記録を保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', [{ text: '閉じる' }]);
      end();
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
    AccessibilityInfo.announceForAccessibility('保存しました');
    allowLeave();
    router.back();
  }

  async function remove() {
    if (!begin('delete')) return;
    try {
      await deleteBrew(brew.id);
    } catch (cause) {
      console.error('抽出の記録を削除できませんでした。', cause);
      Alert.alert('削除できませんでした', 'もう一度削除してください。', [{ text: '閉じる' }]);
      end();
      return;
    }
    allowLeave();
    router.back();
  }

  function confirmDelete() {
    if (busy) return;
    Keyboard.dismiss();
    Alert.alert('この抽出の記録を削除しますか？', `${entry.spokenDate}の${entry.bean ? `「${entry.bean.name}」の` : ''}記録を削除します。元に戻すことはできません。`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { void remove(); } },
    ], { userInterfaceStyle: theme.scheme });
  }

  return (
    <Screen footer={
      <Button label="確定" accessibilityHint="書き換えを保存して戻ります" busy={operation === 'save'} disabled={busy || !check.changed || check.edit === null} onPress={() => { void confirm(); }} />
    }>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <BackBar disabled={busy} onBack={() => router.back()} action={<IconButton icon="delete" label="この抽出の記録を削除" disabled={busy} onPress={confirmDelete} />}>
        <AppText variant="number" tone="textMuted" accessibilityLabel={entry.spokenDate}>{entry.date}</AppText>
      </BackBar>
      <View style={{ gap: theme.space.xl }}>
        <View style={{ gap: theme.space.lg }}>
          <BeanChooser bean={bean} beans={beans} disabled={busy} onChoose={(chosen, all) => {
            setBeans(all);
            setDraft((current) => ({ ...current, beanId: chosen?.id ?? null }));
          }} />
          <TastingPeople tasting={tasting} bean={bean} />
        </View>
        <ConditionCells conditions={draft} onChange={setNumber} disabled={busy}>
          <NumberCell kind="duration" label="総抽出時間" name="総抽出時間" value={draft.durationSec} start={dialStarts.duration}
            onChange={(value) => setNumber('durationSec', value)} disabled={busy} />
        </ConditionCells>
        {draft.pours.length > 0 && <PourTable pours={draft.pours} waterWeight={draft.waterWeight} issue={check.issue} onChange={setPour} disabled={busy} />}
        <TastingNotes tasting={tasting} />
      </View>
    </Screen>
  );
}
