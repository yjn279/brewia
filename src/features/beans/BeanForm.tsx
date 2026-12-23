import { useRef, useState, type ReactNode } from 'react';
import { Alert, Keyboard } from 'react-native';
import { Button, CellGroup, CellRow, CountryFlag, RoastSwatch, Screen, SelectField, TextField } from '@/components';
import { createBean, updateBean } from '@/db';
import { COUNTRIES, PROCESSES, ROASTS } from '@/domain/choices';
import type { Bean } from '@/domain/types';
import { beanFormChanged, beanFormValues, canSaveBean, validateBeanForm, type BeanFormValues } from './form';

const countryOptions = COUNTRIES.map(({ id, label }) => ({ value: id, title: label, leading: <CountryFlag country={id} /> }));
const roastOptions = ROASTS.map(({ id, label }) => ({ value: id, title: label, leading: <RoastSwatch roast={id} large /> }));
const processOptions = PROCESSES.map(({ id, label }) => ({ value: id, title: label }));

type Operation = 'save' | 'delete';

// 豆の登録（bean なし）と編集の書きかけと、いま行っている処理。描くのは BeanForm で、戻り方と、書きかけがあるときの確認は、使う側が決める。
// 処理は 1 つだけで、begin で始め、end で終える。reset は書きかけを捨て、開いたときの値に戻す。
export function useBeanForm(bean?: Bean) {
  const [values, setValues] = useState(() => beanFormValues(bean));
  const [operation, setOperation] = useState<Operation | null>(null);
  const busyRef = useRef(false);
  const begin = (next: Operation) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setOperation(next);
    return true;
  };
  const end = () => {
    busyRef.current = false;
    setOperation(null);
  };
  const reset = () => { setValues(beanFormValues(bean)); end(); };
  return { bean, values, setValues, changed: beanFormChanged(values, bean), operation, busy: operation !== null, begin, end, reset };
}

// 豆の登録と編集の欄と「保存」。すべての欄を 1 つの組に並べ、1 画面に収める。必須は先頭の名前だけで、空のあいだは保存を押せない。
// header は上端の行。保存すると onSaved を呼び、できなければ知らせて書きかけを残す。
export function BeanForm({ form, header, onSaved }: { form: ReturnType<typeof useBeanForm>; header: ReactNode; onSaved: (bean: Bean) => void }) {
  const { bean, values, setValues, operation, busy, begin, end } = form;
  const result = validateBeanForm(values);
  const savable = canSaveBean(values);
  const priceError = result.valid ? undefined : result.errors.price;

  function change<Key extends keyof BeanFormValues>(key: Key, value: BeanFormValues[Key]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    if (!result.valid) throw new Error('保存できない入力で保存が押されました。');
    if (!begin('save')) return;
    Keyboard.dismiss();
    let saved: Bean;
    try {
      saved = await (bean ? updateBean(bean.id, result.input) : createBean(result.input));
    } catch (error) {
      console.error('豆の保存に失敗しました', error);
      Alert.alert('保存できませんでした', '入力内容はそのままです。もう一度保存してください。', [{ text: '閉じる' }]);
      end();
      return;
    }
    onSaved(saved);
  }

  return (
    <Screen footer={<Button label="保存" busy={operation === 'save'} disabled={busy || !savable} onPress={() => { void save(); }} />}>
      {header}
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
