import { AccessibilityInfo, Alert, Keyboard, View, useWindowDimensions } from 'react-native';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppText, BeanChooser, Button, ConditionsEditor, FormGroup, Icon, IconButton, IssueText, Screen, StepLine, TextField, useConfirmDiscard, useTextScale } from '@/components';
import { deleteBrew, updateBrew } from '@/db';
import type { Bean } from '@/domain/types';
import { useTheme } from '@/theme';
import { durationText, spokenDuration, spokenPour, type RecordEntry } from './model';
import { TastingNotes, TastingPeople, TastingSheets, useTasting } from './Tasting';

// 1 つの抽出の記録。いつでも書ける 1 つの画面で、書き換えは「確定」でまとめて保存し、開いたもとの画面に戻る。
// 上から、戻る・豆・削除と日時、飲んだ人と味わいの図。その下に面で囲んだ 3 つのまとまり、条件（総抽出時間と 4 欄）、投目と累計湯量、メモ。
// 味わいの部分（飲んだ人と図・メモ・名前の面）は、タイマーの画面と同じ部品で描く。
export function RecordDetail({ entry, beans, guestNames, selfName }: { entry: RecordEntry; beans: Bean[]; guestNames: string[]; selfName: string | null }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const figureScale = useTextScale('figure');
  const tasting = useTasting(entry.brew, selfName);
  const { brew, draft, setDraft, check, operation, busy, begin, end } = tasting;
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
      <View style={{ gap: theme.space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -theme.space.sm }}>
          <IconButton icon="back" label="戻る" disabled={busy} onPress={() => router.back()} />
          <BeanChooser bean={bean} beans={beans} disabled={busy} onChoose={(chosen) => setDraft((current) => ({ ...current, beanId: chosen?.id ?? null }))} />
          <IconButton icon="delete" label="この抽出の記録を削除" tone="danger" disabled={busy} onPress={confirmDelete} />
        </View>
        <AppText variant="caption" tone="textMuted" accessibilityLabel={entry.spokenDate} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{entry.date}</AppText>
      </View>
      <TastingPeople tasting={tasting} />
      <FormGroup>
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="総抽出時間" accessibilityValue={{ text: spokenDuration(brew.durationSec) }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
          <Icon name="duration" scale={figureScale} />
          <AppText variant="figure">{durationText(brew.durationSec)}</AppText>
        </View>
        <ConditionsEditor form={draft.conditions} onChange={(field, value) => setDraft((current) => ({ ...current, conditions: { ...current.conditions, [field]: value } }))} disabled={busy} />
      </FormGroup>
      {brew.pours.length > 0 && (
        <FormGroup>
          <View style={{ gap: theme.space.sm }}>
            <AppText variant="overline" tone="textMuted" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
              style={{ alignSelf: stacked ? 'flex-start' : 'flex-end', width: stacked ? undefined : theme.size.pourWater }}>累計湯量</AppText>
            {brew.pours.map((pour, index) => {
              const error = check.errors.pour?.index === index && check.errors.pour.field === 'water' ? check.errors.pour : undefined;
              return (
                <StepLine key={index} number={index + 1} start={pour.start} end={pour.end} water={pour.water} label={`${index + 1} 投目`} value={spokenPour(pour)}
                  field={
                    <TextField label={`${index + 1} 投目の累計湯量、グラム`} mark={null} value={draft.pours[index].water} unit="g" inputMode="decimal"
                      editable={!busy} error={error} errorText={false}
                      onChangeText={(value) => setDraft((current) => ({ ...current, pours: current.pours.map((form, at) => (at === index ? { ...form, water: value } : form)) }))} />
                  } />
              );
            })}
            {check.errors.pour && <IssueText issue={check.errors.pour} />}
          </View>
        </FormGroup>
      )}
      <TastingNotes tasting={tasting} />
      <TastingSheets tasting={tasting} guestNames={guestNames} />
    </Screen>
  );
}
