import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, View } from 'react-native';
import { Button, CellGroup, CellRow, CountryFlag, CountryMark, RoastSwatch, Screen, SelectField, TextField } from '@/components';
import { confirm, failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { createBean, deleteBean, updateBean } from '@/db';
import { COUNTRIES, PROCESSES, ROASTS } from '@/domain/choices';
import type { Bean } from '@/domain/types';
import type { LabelBean } from '@/logic/label';
import { useTheme } from '@/theme';
import { beanFormChanged, beanFormValues, fillFromPhoto, validateBeanForm, type BeanDraft, type BeanFormValues } from './form';

// 生産国と焙煎度の選択肢。豆の一覧の絞り込みでも使う。
export const countryOptions = COUNTRIES.map(({ id, label, area }) => ({ value: id, title: label, section: area, leading: <CountryMark country={id} /> }));
export const roastOptions = ROASTS.map(({ id, label }) => ({ value: id, title: label, leading: <RoastSwatch roast={id} large /> }));
const processOptions = PROCESSES.map(({ id, label }) => ({ value: id, title: label }));

// 豆の登録（bean なし）と編集の書きかけと、処理中かどうか。描くのは BeanForm で、戻り方と、書きかけがあるときの確認は、使う側が決める。初めは登録。
// change は欄を書き換え、fill は写真から読んだ内容を入れて、写真から入った欄を返す（1 つも入らなければ空）。session は、書きかけを捨てるか画面を離れるたびに変わる番号。
// 処理（保存と削除）は 1 つだけで、begin で始め、end で終える。start は書きかけを捨て、渡した豆の編集（なければ登録）を始める。turn は、start のたびに変わる番号。
export function useBeanForm() {
  const [{ bean, turn }, setTarget] = useState<{ bean?: Bean; turn: number }>({ turn: 0 });
  const [draft, setDraft] = useState<BeanDraft>(() => ({ values: beanFormValues(), fromPhoto: [] }));
  // 写真を読むあいだも書き続けられるので、読み終えたときの書きかけに入れる。
  const latest = useRef(draft);
  const update = (next: BeanDraft) => { latest.current = next; setDraft(next); };
  const change = <Key extends keyof BeanFormValues>(key: Key, value: BeanFormValues[Key]) => {
    const { values, fromPhoto } = latest.current;
    update({ values: { ...values, [key]: value }, fromPhoto: fromPhoto.filter((filled) => filled !== key) });
  };
  const fill = (read: LabelBean) => {
    const next = fillFromPhoto(latest.current, read);
    if (next) update(next);
    return next?.fromPhoto ?? [];
  };
  const session = useRef(0);
  useEffect(() => () => { session.current += 1; }, []);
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
  const start = (next?: Bean) => {
    session.current += 1;
    setTarget({ bean: next, turn: session.current });
    update({ values: beanFormValues(next), fromPhoto: [] });
    end();
  };
  return { bean, turn, ...draft, change, fill, session, changed: beanFormChanged(draft.values, bean), busy, begin, end, start };
}

// 豆を消してよいかを確かめ、消すと onDeleted を呼ぶ。できなければ知らせて、書きかけを残す。
function confirmDeleteBean({ begin, end }: ReturnType<typeof useBeanForm>, { id, name }: Bean, onDeleted: () => void) {
  async function remove() {
    if (!begin()) return;
    Keyboard.dismiss();
    try {
      await deleteBean(id);
    } catch (error) {
      failed('削除できませんでした', 'もう一度削除してください。', error);
      end();
      return;
    }
    onDeleted();
  }
  confirm({
    title: 'この豆を削除しますか？',
    message: `「${name}」を削除します。この豆の抽出の記録は豆なしで残ります。元に戻すことはできません。`,
    action: '削除する',
    onConfirm: () => { void remove(); },
  });
}

// 豆の登録と編集の欄と「確定」。欄は、名前とロースター、豆の素性、価格とメモの 3 枚のまとまりの面に並べる。必須は先頭の名前だけで、空のあいだは「確定」を押せない。編集の「確定」は、書き換えがあるときだけ出す。
// 写真から入ったままの欄には、名前の横に印を付ける。
// header は上端の行。保存すると onSaved を呼び、できなければ知らせて書きかけを残す。編集では、欄の下に削除のボタンを置き、消すと onDeleted を呼ぶ。
export function BeanForm({ form, header, onSaved, onDeleted }: { form: ReturnType<typeof useBeanForm>; header: ReactNode; onSaved: (bean: Bean) => void; onDeleted: (bean: Bean) => void }) {
  const { bean, values, fromPhoto, change, changed, busy, begin, end } = form;
  const { space } = useTheme();
  const result = validateBeanForm(values);
  // 名前が入っていて、価格が正しいときだけ保存を押せる。ロースターは空でもよい。
  const savable = result.valid;
  const priceError = result.valid ? undefined : result.errors.price;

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
      <View style={{ gap: space.xl }}>
        <View style={{ gap: space.gap }}>
          <CellGroup pad={space.none}>
            <TextField label="名前" fromPhoto={fromPhoto.includes('name')} accessibilityHint="必須" required value={values.name} onChangeText={(value) => change('name', value)} editable={!busy} />
            <TextField label="ロースター" fromPhoto={fromPhoto.includes('roaster')} value={values.roaster} onChangeText={(value) => change('roaster', value)} editable={!busy} />
          </CellGroup>
          <CellGroup pad={space.none}>
            <CellRow>
              <SelectField label="生産国" fromPhoto={fromPhoto.includes('country')} value={values.country} options={countryOptions} mark={values.country && <CountryFlag country={values.country} />} onChange={(value) => change('country', value)} disabled={busy} />
              <SelectField label="焙煎度" fromPhoto={fromPhoto.includes('roast')} value={values.roast} options={roastOptions} mark={values.roast && <RoastSwatch roast={values.roast} />} onChange={(value) => change('roast', value)} disabled={busy} />
            </CellRow>
            <CellRow>
              <TextField label="地域" fromPhoto={fromPhoto.includes('region')} value={values.region} onChangeText={(value) => change('region', value)} editable={!busy} />
              <TextField label="農園" fromPhoto={fromPhoto.includes('farm')} value={values.farm} onChangeText={(value) => change('farm', value)} editable={!busy} />
            </CellRow>
            <CellRow>
              <TextField label="品種" fromPhoto={fromPhoto.includes('variety')} value={values.variety} onChangeText={(value) => change('variety', value)} editable={!busy} />
              <SelectField label="精製方法" fromPhoto={fromPhoto.includes('process')} value={values.process} options={processOptions} onChange={(value) => change('process', value)} disabled={busy} />
            </CellRow>
          </CellGroup>
          <CellGroup pad={space.none}>
            <TextField label="価格" accessibilityLabel="価格、円" value={values.price} onChangeText={(value) => change('price', value)} inputMode="numeric" unit="円" error={priceError} editable={!busy} />
            <TextField label="メモ" fromPhoto={fromPhoto.includes('notes')} value={values.notes} onChangeText={(value) => change('notes', value)} memo editable={!busy} />
          </CellGroup>
        </View>
        {bean && <Button label="この豆を削除" tone="danger" size="small" busy={busy} onPress={() => confirmDeleteBean(form, bean, () => onDeleted(bean))} style={{ alignSelf: 'center' }} />}
      </View>
    </Screen>
  );
}
