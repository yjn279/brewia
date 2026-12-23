import { useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import { router, Stack } from 'expo-router';
import { BackBar, Button, CellGroup, CellRow, CountryFlag, IconButton, RoastSwatch, Screen, SelectField, TextField, useConfirmDiscard } from '@/components';
import { createBean, deleteBean, updateBean } from '@/db';
import { COUNTRIES, PROCESSES, ROASTS } from '@/domain/choices';
import type { Bean } from '@/domain/types';
import { useTheme } from '@/theme';
import { beanFormChanged, beanFormValues, canSaveBean, validateBeanForm, type BeanFormValues } from './form';

const countryOptions = COUNTRIES.map(({ id, label }) => ({ value: id, title: label, leading: <CountryFlag country={id} /> }));
const roastOptions = ROASTS.map(({ id, label }) => ({ value: id, title: label, leading: <RoastSwatch roast={id} large /> }));
const processOptions = PROCESSES.map(({ id, label }) => ({ value: id, title: label }));

// 豆の登録と編集。すべての欄を 1 つの組に並べ、1 画面に収める。必須は先頭の名前だけで、空のあいだは保存を押せない。
export function BeanForm({ bean }: { bean?: Bean }) {
  const theme = useTheme();
  const [values, setValues] = useState(() => beanFormValues(bean));
  const [operation, setOperation] = useState<'save' | 'delete' | null>(null);
  const busyRef = useRef(false);
  const busy = operation !== null;
  const result = validateBeanForm(values);
  const savable = canSaveBean(values);
  const allowLeave = useConfirmDiscard(beanFormChanged(values, bean));
  const priceError = result.valid ? undefined : result.errors.price;

  function change<Key extends keyof BeanFormValues>(key: Key, value: BeanFormValues[Key]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    if (busyRef.current) return;
    if (!result.valid) throw new Error('保存できない入力で保存が押されました。');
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
    allowLeave();
    router.back();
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
    allowLeave();
    router.back();
  }

  function confirmDelete() {
    if (!bean || busyRef.current) return;
    Keyboard.dismiss();
    Alert.alert(
      'この豆を削除しますか？',
      `「${bean.name}」を削除します。この豆の抽出の記録は豆なしで残ります。元に戻すことはできません。`,
      [
        { text: 'キャンセル', style: 'cancel' },
        { text: '削除する', style: 'destructive', onPress: () => { void remove(); } },
      ],
      { userInterfaceStyle: theme.scheme },
    );
  }

  return (
    <Screen footer={<Button label="保存" busy={operation === 'save'} disabled={busy || !savable} onPress={() => { void save(); }} />}>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <BackBar disabled={busy} onBack={() => router.back()} action={bean && <IconButton icon="delete" label="この豆を削除" disabled={busy} onPress={confirmDelete} />} />
      <CellGroup>
        <TextField label="名前" accessibilityHint="必須" required value={values.name} onChangeText={(value) => change('name', value)} editable={!busy} />
        <TextField label="ロースター" value={values.roaster} onChangeText={(value) => change('roaster', value)} editable={!busy} />
        <CellRow>
          <SelectField label="生産国" value={values.country} options={countryOptions} mark={values.country && <CountryFlag country={values.country} />} onChange={(value) => change('country', value)} disabled={busy} />
          <SelectField label="焙煎度" value={values.roast} options={roastOptions} mark={values.roast && <RoastSwatch roast={values.roast} />} onChange={(value) => change('roast', value)} disabled={busy} />
        </CellRow>
        <CellRow>
          <TextField label="地域" value={values.region} onChangeText={(value) => change('region', value)} editable={!busy} />
          <TextField label="農園" value={values.farm} onChangeText={(value) => change('farm', value)} editable={!busy} />
        </CellRow>
        <CellRow>
          <TextField label="品種" value={values.variety} onChangeText={(value) => change('variety', value)} editable={!busy} />
          <SelectField label="精製方法" value={values.process} options={processOptions} onChange={(value) => change('process', value)} disabled={busy} />
        </CellRow>
        <TextField label="価格" accessibilityLabel="価格、円" value={values.price} onChangeText={(value) => change('price', value)} inputMode="numeric" unit="円" error={priceError} editable={!busy} />
        <TextField label="メモ" value={values.notes} onChangeText={(value) => change('notes', value)} memo editable={!busy} />
      </CellGroup>
    </Screen>
  );
}
