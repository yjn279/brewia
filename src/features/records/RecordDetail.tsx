import { useRef, useState } from 'react';
import { Alert, Keyboard, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, ConditionFacts, ConditionsEditor, ListRow, Screen, ScreenHeader, SectionHeading, TastePad, TextField } from '@/components';
import { clearBrewTaste, deleteBrew, setBrewTaste, updateBrew } from '@/db';
import type { Taste } from '@/domain/types';
import { formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';
import { describeLap, describePour, recordEntry, recordForm, validateRecordForm, type RecordEntry, type RecordForm } from './model';

export function RecordDetail({ initial }: { initial: RecordEntry }) {
  const theme = useTheme();
  const [entry, setEntry] = useState(initial);
  const [form, setForm] = useState<RecordForm | null>(null);
  const [operation, setOperation] = useState<'taste' | 'conditions' | 'delete' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const busyRef = useRef(false);
  const busy = operation !== null;
  const { brew, bean } = entry;
  const goToList = () => router.dismissTo('/(tabs)/records');

  function back() {
    if (busyRef.current) return;
    if (form === null) { goToList(); return; }
    Keyboard.dismiss();
    Alert.alert('編集中の内容を破棄しますか？', '条件とメモの変更は保存されません。味わいの記録には影響しません。', [
      { text: '編集を続ける', style: 'cancel' },
      { text: '破棄して戻る', style: 'destructive', onPress: goToList },
    ], { userInterfaceStyle: theme.scheme });
  }

  async function saveTaste(taste: Taste | null) {
    if (busyRef.current) return;
    busyRef.current = true;
    setOperation('taste');
    setNotice(null);
    try {
      const saved = taste === null ? await clearBrewTaste(brew.id) : await setBrewTaste(brew.id, taste);
      setEntry(recordEntry(saved, bean));
      setNotice(taste === null ? '味わいを未記録に戻しました。' : '味わいを保存しました。再タップで修正できます。');
    } catch (cause) {
      console.error('味わいを保存できませんでした。', cause);
      Alert.alert('味わいを保存できませんでした', 'もう一度パッドをタップするか、未記録に戻す操作をしてください。', [{ text: '閉じる' }]);
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  async function saveConditions() {
    if (busyRef.current || form === null) return;
    const result = validateRecordForm(form);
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
      Alert.alert('保存できませんでした', '入力内容はそのままです。もう一度「条件とメモを保存」を押してください。', [{ text: '閉じる' }]);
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
    Alert.alert('この抽出の記録を削除しますか？', `${entry.date}の「${bean.name}」の記録を削除します。元に戻すことはできません。`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { void remove(); } },
    ], { userInterfaceStyle: theme.scheme });
  }

  const card = { gap: theme.space.md, padding: theme.space.lg, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface };
  return (
    <Screen footer={form !== null ? <Button label={operation === 'conditions' ? '保存中…' : '条件とメモを保存'} disabled={busy} onPress={() => { void saveConditions(); }} /> : undefined}>
      <Stack.Screen options={{ gestureEnabled: !busy && form === null }} />
      <View style={{ gap: theme.space.xs }}>
        <ScreenHeader title={bean.name} back={{ label: '記録の一覧に戻る', onPress: back, disabled: busy }} />
        <AppText variant="caption" tone="textMuted">{entry.date}・{bean.roaster}</AppText>
      </View>
      <View style={card}>
        <SectionHeading title="味わい" />
        <TastePad value={brew.taste} onChange={(taste) => { void saveTaste(taste); }} disabled={busy} />
        {(operation === 'taste' || notice) && <AppText variant="caption" tone="accent" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">{operation === 'taste' ? '味わいを保存中…' : notice}</AppText>}
      </View>
      <View style={{ gap: theme.space.sm }}>
        <SectionHeading title="抽出の時間" />
        <ListRow title="総抽出時間" detail={formatClock(brew.durationSec)} />
      </View>
      <View style={{ gap: theme.space.sm }}>
        <SectionHeading title="ラップ" description={brew.laps.length === 0 ? 'この抽出にはラップの記録がありません。' : '湯量は注ぎ始めからの合計です。'} />
        <View>
          {brew.laps.map((lap) => <ListRow key={lap.number} title={`${lap.number} 投目`} description={describeLap(lap)} />)}
        </View>
      </View>
      {form === null ? <>
        <View style={{ gap: theme.space.md }}>
          <SectionHeading title="条件とメモ" />
          <View style={card}>
            <ConditionFacts conditions={brew} />
          </View>
        </View>
        <View style={{ gap: theme.space.sm }}>
          <SectionHeading title="注湯の手順" description={brew.pours.length === 0 ? '手順は設定されていません。' : undefined} />
          {brew.pours.length > 0 && <View>{brew.pours.map((pour, index) => <ListRow key={index} title={`${index + 1} 投目`} description={describePour(pour)} />)}</View>}
        </View>
        <View style={{ gap: theme.space.sm }}>
          <SectionHeading title="メモ" />
          <AppText tone={brew.notes ? 'text' : 'textMuted'}>{brew.notes || 'メモはありません。'}</AppText>
        </View>
        <Button label="条件とメモを編集" variant="secondary" disabled={busy} onPress={() => setForm(recordForm(brew))} />
        <Button label={operation === 'delete' ? '削除中…' : 'この抽出の記録を削除'} variant="destructive" disabled={busy} onPress={confirmDelete} />
      </> : <View style={{ gap: theme.space.lg }}>
        <SectionHeading title="条件とメモ" />
        <ConditionsEditor form={form.conditions} onChange={(conditions) => setForm({ ...form, conditions })} disabled={busy} />
        <TextField label="メモ（任意）" value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} multiline editable={!busy} />
        <Button label="条件とメモの変更を破棄" variant="quiet" disabled={busy} onPress={() => { Keyboard.dismiss(); setForm(null); }} />
      </View>}
    </Screen>
  );
}
