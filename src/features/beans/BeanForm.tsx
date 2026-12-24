import { useRef, useState, type ReactNode } from 'react';
import { Keyboard } from 'react-native';
import { Button, CellGroup, CellRow, CountryFlag, RoastSwatch, Screen, SelectField, TextField } from '@/components';
import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { createBean, updateBean } from '@/db';
import { COUNTRIES, PROCESSES, ROASTS } from '@/domain/choices';
import type { Bean } from '@/domain/types';
import { beanFormChanged, beanFormValues, canSaveBean, validateBeanForm, type BeanFormValues } from './form';

// 生産国と焙煎度の選択肢。豆の一覧の絞り込みでも使う。
export const countryOptions = COUNTRIES.map(({ id, label }) => ({ value: id, title: label, leading: <CountryFlag country={id} /> }));
export const roastOptions = ROASTS.map(({ id, label }) => ({ value: id, title: label, leading: <RoastSwatch roast={id} large /> }));
const processOptions = PROCESSES.map(({ id, label }) => ({ value: id, title: label }));

// 豆の登録（bean なし）と編集の書きかけと、処理中かどうか。描くのは BeanForm で、戻り方と、書きかけがあるときの確認は、使う側が決める。
// 処理（保存と削除）は 1 つだけで、begin で始め、end で終える。reset は書きかけを捨て、開いたときの値に戻す。
export function useBeanForm(bean?: Bean) {
  const [values, setValues] = useState(() => beanFormValues(bean));
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const begin = () => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    return true;
  };
  const end = () => {
    busyRef.current = false;
    setBusy(false);
  };
  const reset = () => { setValues(beanFormValues(bean)); end(); };
  return { bean, values, setValues, changed: beanFormChanged(values, bean), busy, begin, end, reset };
}

// 豆の登録と編集の欄と「確定」。すべての欄を 1 つの組に並べ、1 画面に収める。必須は先頭の名前だけで、空のあいだは「確定」を押せない。編集の「確定」は、書き換えがあるときだけ出す。
// header は上端の行。保存すると onSaved を呼び、できなければ知らせて書きかけを残す。
export function BeanForm({ form, header, onSaved }: { form: ReturnType<typeof useBeanForm>; header: ReactNode; onSaved: (bean: Bean) => void }) {
  const { bean, values, setValues, changed, busy, begin, end } = form;
  const result = validateBeanForm(values);
  const savable = canSaveBean(values);
  const priceError = result.valid ? undefined : result.errors.price;

  function change<Key extends keyof BeanFormValues>(key: Key, value: BeanFormValues[Key]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    if (!result.valid) throw new Error('保存できない入力で「確定」が押されました。');
    if (!begin()) return;
    Keyboard.dismiss();
    let saved: Bean;
    try {
      saved = await (bean ? updateBean(bean.id, result.input) : createBean(result.input));
    } catch (error) {
      failed('保存できませんでした', '入力内容はそのままです。もう一度「確定」を押してください。', error);
      end();
      return;
    }
    succeeded('保存しました');
    onSaved(saved);
  }

  return (
    <Screen header={header} footerIdle={bean !== undefined && !changed} footer={<Button label="確定" busy={busy} disabled={!savable} onPress={() => { void save(); }} />}>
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
