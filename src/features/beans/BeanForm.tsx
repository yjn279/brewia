import { useRef, useState } from 'react';
import { Alert, Keyboard, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Screen, ScreenHeader, SectionHeading, SelectField, TextField } from '@/components';
import { createBean, deleteBean, updateBean } from '@/db';
import { COUNTRIES, PROCESSES, ROASTS } from '@/domain/choices';
import type { Bean } from '@/domain/types';
import { useTheme } from '@/theme';
import { beanFormValues, validateBeanForm, type BeanFormValues } from './form';

const countryOptions = COUNTRIES.map(({ id, label }) => ({ value: id, label }));
const roastOptions = ROASTS.map(({ id, label }) => ({ value: id, label }));
const processOptions = PROCESSES.map(({ id, label }) => ({ value: id, label }));

export function BeanForm({ bean }: { bean?: Bean }) {
  const theme = useTheme();
  const [values, setValues] = useState(() => beanFormValues(bean));
  const [submitted, setSubmitted] = useState(false);
  const [operation, setOperation] = useState<'save' | 'delete' | null>(null);
  const busyRef = useRef(false);
  const busy = operation !== null;
  const result = validateBeanForm(values);
  const errors = submitted && !result.valid ? result.errors : {};
  const goToList = () => router.dismissTo('/(tabs)/beans');

  function change<Key extends keyof BeanFormValues>(key: Key, value: BeanFormValues[Key]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    if (busyRef.current) return;
    setSubmitted(true);
    if (!result.valid) {
      Alert.alert('入力を確認してください', Object.values(result.errors).join('\n'), [{ text: '確認する' }]);
      return;
    }
    busyRef.current = true;
    setOperation('save');
    Keyboard.dismiss();
    try {
      if (bean) await updateBean(bean.id, result.input);
      else await createBean(result.input);
    } catch (error) {
      console.error('豆の保存に失敗しました', error);
      Alert.alert('保存できませんでした', '入力内容はそのままです。もう一度保存してください。', [{ text: '閉じる' }]);
      busyRef.current = false;
      setOperation(null);
      return;
    }
    goToList();
  }

  async function remove() {
    if (!bean || busyRef.current) return;
    busyRef.current = true;
    setOperation('delete');
    try {
      await deleteBean(bean.id);
    } catch (error) {
      console.error('豆の削除に失敗しました', error);
      Alert.alert('削除できませんでした', 'もう一度削除してください。', [{ text: '閉じる' }]);
      busyRef.current = false;
      setOperation(null);
      return;
    }
    goToList();
  }

  function confirmDelete() {
    if (!bean || busyRef.current) return;
    Keyboard.dismiss();
    Alert.alert(
      'この豆を削除しますか？',
      `「${bean.name}」と、この豆の抽出の記録もすべて削除されます。元に戻すことはできません。`,
      [
        { text: 'キャンセル', style: 'cancel' },
        { text: '削除する', style: 'destructive', onPress: () => { void remove(); } },
      ],
      { userInterfaceStyle: theme.scheme },
    );
  }

  return (
    <Screen footer={
      <Button label={operation === 'save' ? '保存中…' : operation === 'delete' ? '削除中…' : '保存する'} disabled={busy} onPress={() => { void save(); }} />
    }>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <ScreenHeader title={bean ? '豆の編集' : '豆の登録'} back={{ text: '豆', label: '豆の一覧に戻る', onPress: goToList, disabled: busy }} />
      <View style={{ gap: theme.space.lg }}>
        <AppText tone="textMuted">名前とロースターだけで保存できます。</AppText>
        <TextField label="名前（必須）" value={values.name} onChangeText={(value) => change('name', value)} error={errors.name} editable={!busy} />
        <TextField label="ロースター（必須）" value={values.roaster} onChangeText={(value) => change('roaster', value)} error={errors.roaster} editable={!busy} />
      </View>
      <View style={{ gap: theme.space.lg, marginTop: theme.space.lg }}>
        <SectionHeading title="豆の情報" description="分かるところだけ、あとからでも。すべて任意です。" />
        <SelectField label="生産国" value={values.country} options={countryOptions} onChange={(value) => change('country', value)} disabled={busy} />
        <SelectField label="焙煎度" value={values.roast} options={roastOptions} onChange={(value) => change('roast', value)} disabled={busy} />
        <SelectField label="精製方法" value={values.process} options={processOptions} onChange={(value) => change('process', value)} disabled={busy} />
        <TextField label="地域" value={values.region} onChangeText={(value) => change('region', value)} editable={!busy} />
        <TextField label="農園" value={values.farm} onChangeText={(value) => change('farm', value)} editable={!busy} />
        <TextField label="品種" value={values.variety} onChangeText={(value) => change('variety', value)} editable={!busy} />
        <TextField label="価格（円）" value={values.price} onChangeText={(value) => change('price', value)} inputMode="numeric" hint="0 以上の整数" error={errors.price} editable={!busy} />
        <TextField label="メモ" value={values.notes} onChangeText={(value) => change('notes', value)} multiline editable={!busy} />
      </View>
      {bean && (
        <View style={{ marginTop: theme.space.xl, gap: theme.space.sm }}>
          <AppText variant="caption" tone="textMuted">削除すると、この豆の抽出の記録もすべて消えます。</AppText>
          <Button label="この豆を削除" variant="destructive" onPress={confirmDelete} disabled={busy} />
        </View>
      )}
    </Screen>
  );
}
