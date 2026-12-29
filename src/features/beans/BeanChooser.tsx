import { useState, type ComponentProps } from 'react';
import { Keyboard, View } from 'react-native';
import { AppText, beanRow, ChoiceCell, confirmDiscard, CountryFlag, Header, HeaderTip, IconButton, OptionList, Sheet, SheetPages, TasteMark } from '@/components';
import { describeTaste } from '@/components/taste';
import { countryOf } from '@/domain/choices';
import type { Bean, Brew, Taste } from '@/domain/types';
import { useTheme } from '@/theme';
import { BeanListFooter, useBeanFilter } from './BeanFilter';
import { BeanForm, confirmDeleteBean, useBeanForm } from './BeanForm';
import { PhotoButton } from './PhotoButton';

// brews はすべての抽出で、行の前回の味わいを引く。
// onChoose の beans は、選んだ豆を含む豆の一覧。選ぶ面で登録した豆は、渡された一覧の先頭（いちばん新しい豆の位置）に加わっている。
// onChange は、選ぶ面で豆を直したか消したとき。beans は直した内容か、消した豆のない一覧で、使う側は、その内容になったら done を行う。
type ChooseBean = {
  bean: Bean | null; beans: Bean[]; brews: readonly Brew[]; used?: boolean;
  onChoose: (bean: Bean | null, beans: Bean[]) => void; onChange: (beans: Bean[], done: () => void) => void;
};

// 使う豆の面。生産国の国旗と豆の名前（大きな文字でも 2 行まで。豆なしは「-」）を出し、押すと豆を選ぶ面が下から出る。
// previous は、右端に小さな印で添える前回の自分の味わい（null は未記録）。前回の抽出がなければ渡さない。landing はその印へ丸が飛んでくるとき。inline は名前と値を 1 行に並べる低い面で、locked は選び直せない間。
// used は、淹れ終えた一杯で使った豆を聞くとき。欄の名前が変わり、豆が 1 つもなければ、一覧を飛ばして登録から始まる。
export function BeanChooser({ previous, landing, inline, disabled, locked, ...choice }: ChooseBean & {
  previous?: Taste | null; landing?: ComponentProps<typeof TasteMark>['landing']; inline?: boolean; disabled?: boolean; locked?: boolean;
}) {
  const theme = useTheme();
  const { bean, used } = choice;
  return (
    <ChoiceCell inline={inline} label={used ? '使った豆' : '使う豆'} name={used ? '使った豆' : '豆'} spoken={bean ? [bean.name, bean.roaster, bean.country && countryOf(bean.country).label].filter(Boolean).join('、') : 'なし'} disabled={disabled} locked={locked}
      trailing={previous !== undefined && (
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="前回の味わい" accessibilityValue={{ text: describeTaste(previous) }}
          style={{ marginLeft: theme.space.sm }}>
          <TasteMark value={previous} landing={landing} />
        </View>
      )}
      sheet={(state) => <BeanSheet {...state} {...choice} />}>
      {bean?.country && <CountryFlag country={bean.country} />}
      <AppText variant="label" oneLine name maxLines={2}>{bean?.name ?? '-'}</AppText>
    </ChoiceCell>
  );
}

// 豆を選ぶ面。先頭の「-」で豆なしを選べる。下の帯で、豆を足し、絞り込める。絞り込みは、面を閉じると元に戻る。
// 「追加」か行の鉛筆を押すと、面はそのままで中身が豆の欄に替わる。登録を確定するとその豆を選んで閉じ、編集を確定するか豆を消すと、選んでいる豆は変えずに一覧へ戻る。
// used で豆が 1 つもないときに開くと、登録の欄だけを出す。戻る一覧がないので、× で閉じる。
// 欄から戻るときも閉じるときも、書きかけがあれば確かめ、処理中は動かない。
function BeanSheet({ open, onClose, bean, beans, brews, used, onChoose, onChange }: ChooseBean & { open: boolean; onClose: () => void }) {
  const form = useBeanForm();
  const list = useBeanFilter(beans);
  // form は一覧から開いた豆の欄、only は一覧を飛ばして出した登録の欄。
  const [page, setPage] = useState<'list' | 'form' | 'only'>('list');
  const [opened, setOpened] = useState(open);
  if (open !== opened) {
    setOpened(open);
    if (open && used && beans.length === 0) setPage('only');
  }
  const write = (target?: Bean) => { form.start(target); setPage('form'); };
  const showList = () => { form.start(); setPage('list'); };
  const leave = (then: () => void) => {
    if (form.busy) return;
    Keyboard.dismiss();
    if (form.changed) confirmDiscard(then);
    else then();
  };
  const close = () => leave(onClose);
  const choose: ChooseBean['onChoose'] = (chosen, all) => { onChoose(chosen, all); onClose(); };
  const editing = form.bean;
  const save = (saved: Bean) => {
    if (editing) onChange(beans.map((candidate) => (candidate.id === saved.id ? saved : candidate)), showList);
    else choose(saved, [saved, ...beans]);
  };
  const remove = (target: Bean) => confirmDeleteBean(form, target, () => onChange(beans.filter(({ id }) => id !== target.id), showList));
  const header = (
    <>
      <Header title={editing ? '豆' : '新しい豆'} backLabel="豆の一覧に戻る" busy={form.busy} onBack={page === 'only' ? undefined : () => leave(showList)}>
        <PhotoButton form={form} />
        <IconButton icon="close" label="閉じる" busy={form.busy} onPress={close} />
      </Header>
      <HeaderTip id={editing ? null : 'photo'} />
    </>
  );
  return (
    <Sheet open={open} onClose={close} onClosed={() => { showList(); list.reset(); }}>
      {/* 開くたびに作り直し、欄を先頭から見せる。 */}
      <SheetPages next={page !== 'list' && <BeanForm key={form.turn} form={form} header={header} onSaved={save} onDelete={remove} />}>
        <OptionList title="豆" value={bean && String(bean.id)} emptyLabel="なし" focus={list.focus}
          options={list.shown.map((candidate) => ({
            value: String(candidate.id), ...beanRow(candidate, brews),
            action: <IconButton inRow icon="edit" label={`${candidate.name}を編集`} onPress={() => write(candidate)} />,
          }))}
          footer={<BeanListFooter beans={beans} list={list} onAdd={() => write()} />}
          onClose={onClose}
          onChoose={(id) => {
            const chosen = id === null ? null : beans.find((candidate) => String(candidate.id) === id);
            if (chosen === undefined) throw new Error('選択した豆が見つかりません。');
            choose(chosen, beans);
          }} />
      </SheetPages>
    </Sheet>
  );
}
