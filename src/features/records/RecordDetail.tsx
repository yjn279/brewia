import { useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Keyboard, View } from 'react-native';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppText, Button, ConditionFacts, ConditionsEditor, Icon, IconButton, Screen, ScreenHeader, StepLine, TastePad, TextField } from '@/components';
import { sameTaste } from '@/components/taste';
import { clearBrewTaste, deleteBrew, setBrewTaste, updateBrew } from '@/db';
import type { Taste } from '@/domain/types';
import { formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';
import { recordEntry, spokenPour, recordForm, validateRecordForm, type RecordEntry, type RecordForm } from './model';

export function RecordDetail({ initial }: { initial: RecordEntry }) {
  const theme = useTheme();
  const [entry, setEntry] = useState(initial);
  const [form, setForm] = useState<RecordForm | null>(null);
  // taste は図で選んでいる味わい。「確定」で保存する。
  const [taste, setTaste] = useState<Taste | null>(initial.brew.taste);
  const [operation, setOperation] = useState<'taste' | 'conditions' | 'delete' | null>(null);
  const busyRef = useRef(false);
  const busy = operation !== null;
  const { brew, bean } = entry;
  const goToList = () => router.dismissTo('/(tabs)/records');
  const tasteChanged = !sameTaste(taste, brew.taste);

  function back() {
    if (busyRef.current) return;
    if (form === null && !tasteChanged) { goToList(); return; }
    Keyboard.dismiss();
    Alert.alert('変更を破棄しますか？', undefined, [
      { text: '続ける', style: 'cancel' },
      { text: '破棄して戻る', style: 'destructive', onPress: goToList },
    ], { userInterfaceStyle: theme.scheme });
  }

  async function confirmTaste() {
    if (busyRef.current || !tasteChanged) return;
    busyRef.current = true;
    setOperation('taste');
    try {
      const saved = taste === null ? await clearBrewTaste(brew.id) : await setBrewTaste(brew.id, taste);
      setEntry(recordEntry(saved, bean));
      setTaste(saved.taste);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
      AccessibilityInfo.announceForAccessibility('保存しました');
    } catch (cause) {
      console.error('味わいを保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '選んだ味わいはそのままです。もう一度「確定」を押してください。', [{ text: '閉じる' }]);
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  async function saveConditions() {
    if (busyRef.current || form === null) return;
    const result = validateRecordForm(brew, form);
    if (!result.valid) {
      Alert.alert('入力を確認してください', Object.values(result.errors).join('\n'), [{ text: '確認する' }]);
      return;
    }
    busyRef.current = true;
    setOperation('conditions');
    Keyboard.dismiss();
    try {
      const saved = await updateBrew(brew.id, result.edit);
      setEntry(recordEntry(saved, bean));
      setForm(null);
    } catch (cause) {
      console.error('条件とメモを保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '入力内容はそのままです。もう一度「保存」を押してください。', [{ text: '閉じる' }]);
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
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
    goToList();
  }

  function confirmDelete() {
    if (busyRef.current) return;
    Alert.alert('この抽出の記録を削除しますか？', `${entry.spokenDate}の${bean ? `「${bean.name}」の` : ''}記録を削除します。元に戻すことはできません。`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { void remove(); } },
    ], { userInterfaceStyle: theme.scheme });
  }

  const editing = form !== null;
  const group = { gap: theme.space.sm };
  return (
    <Screen footer={editing ? <Button label="保存" busy={operation === 'conditions'} disabled={busy} onPress={() => { void saveConditions(); }} /> : undefined}>
      <Stack.Screen options={{ gestureEnabled: !busy && !editing && !tasteChanged }} />
      <View style={{ gap: theme.space.xs }}>
        <ScreenHeader
          title={bean?.name ?? '—'}
          back={{ label: '記録の一覧に戻る', onPress: back, disabled: busy }}
          actions={editing
            ? <IconButton icon="close" label="編集を取り消す" tone="textMuted" disabled={busy} onPress={() => { Keyboard.dismiss(); setForm(null); }} />
            : <IconButton icon="edit" label="条件とメモを編集" disabled={busy} onPress={() => setForm(recordForm(brew))} />}
        />
        <AppText variant="caption" tone="textMuted" accessibilityLabel={entry.spokenDate} style={{ fontVariant: ['tabular-nums'] }}>{entry.date}</AppText>
      </View>
      <View style={{ gap: theme.space.sm }}>
        <TastePad label="味わい" clearable value={taste} saved={brew.taste} onChange={setTaste} disabled={busy} />
        <Button label="確定" accessibilityHint="書き換えを保存します" busy={operation === 'taste'} disabled={busy || !tasteChanged} onPress={() => { void confirmTaste(); }} />
      </View>
      <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="総抽出時間" accessibilityValue={{ text: formatClock(brew.durationSec) }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm }}>
        <Icon name="duration" />
        <AppText variant="figure">{formatClock(brew.durationSec)}</AppText>
      </View>
      {brew.pours.length > 0 && (
        <View style={group}>
          <Icon name="laps" size="small" />
          {brew.pours.map((pour, index) => <StepLine key={index} number={index + 1} seconds={pour.start} water={pour.water} tone="text" label={`${index + 1} 投目`} value={spokenPour(pour)} />)}
        </View>
      )}
      {editing ? <>
        <ConditionsEditor form={form.conditions} onChange={(conditions) => setForm({ ...form, conditions })} disabled={busy} />
        <TextField label="メモ" value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} multiline editable={!busy} />
        <IconButton icon="delete" label="この抽出の記録を削除" tone="danger" disabled={busy} onPress={confirmDelete} style={{ alignSelf: 'center' }} />
      </> : <>
        <ConditionFacts conditions={brew} />
        {brew.notes !== '' && <AppText accessibilityLabel={`メモ、${brew.notes}`}>{brew.notes}</AppText>}
      </>}
    </Screen>
  );
}
