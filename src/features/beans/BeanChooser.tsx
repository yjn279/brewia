import { useState, type ComponentProps } from 'react';
import { Keyboard, View } from 'react-native';
import { AppText, beanRow, Button, CellRow, confirmDiscard, CountryFlag, CountryMark, Fade, Header, HeaderTip, IconButton, ListFooter, OptionList, ChooserRow, ChooserMark, SelectField, Sheet, SheetPages, TasteMark, useListFilter } from '@/components';
import { describeTaste } from '@/components/taste';
import { finishTip } from '@/components/tips';
import { countryOf } from '@/domain/choices';
import type { Bean, Brew, Taste } from '@/domain/types';
import { ALL_BEANS, beanChoices, filterBeans, keepBeanFilter } from '@/logic/filter';
import { useTheme } from '@/theme';
import { BeanForm, confirmDeleteBean, countryOptions, roastOptions, useBeanForm } from './BeanForm';
import { PhotoButton } from './PhotoButton';

const orderOptions = [{ value: 'name', title: '名前順' }, { value: 'roast', title: '焙煎度の浅い順' }] as const;

// brews はすべての抽出で、行の前回の味わいを引く。
// onChoose の beans は、選んだ豆を含む豆の一覧。選ぶ面で登録した豆は、渡された一覧の先頭（いちばん新しい豆の位置）に加わっている。
// onChange は、選ぶ面で豆を直したか消したとき。beans は直した内容か、消した豆のない一覧で、使う側は、その内容になったら done を行う。
type ChooseBean = {
  bean: Bean | null; beans: Bean[]; brews: readonly Brew[];
  onChoose: (bean: Bean | null, beans: Bean[]) => void; onChange: (beans: Bean[], done: () => void) => void;
};

// 使う豆の行。生産国の国旗（豆なしと、生産国のない豆は、うすい豆のアイコン）と豆の名前（豆なしは「-」）を出し、押すと豆を選ぶ面が下から出る。
// previous は、名前の後ろに小さな印で添える前回の自分の味わい（null は未記録）。前回の抽出がなければ渡さない。landing はその印へ丸が飛んでくるとき。locked は選び直せない間（抽出の確定で、下書きを始めるまで）。
// used は淹れ終えた一杯で使った豆を聞くときで、読み上げの名前が替わり、豆なしは選ぶことをうすい文字で促し、豆が 1 つもなければ登録の欄から始まる。
export function BeanChooser({ previous, landing, disabled, locked = false, used = false, ...choice }: ChooseBean & {
  previous?: Taste | null; landing?: ComponentProps<typeof TasteMark>['landing']; disabled?: boolean; locked?: boolean; used?: boolean;
}) {
  const theme = useTheme();
  const row = theme.chooserRow;
  const { bean } = choice;
  return (
    <ChooserRow label={used ? '使った豆' : '使う豆'} spoken={bean ? [bean.name, bean.roaster, bean.country && countryOf(bean.country).label].filter(Boolean).join('、') : 'なし'} disabled={disabled} locked={locked}
      sheet={(state) => <BeanSheet {...state} {...choice} used={used} />}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: row.name }}>
        <View><CountryMark country={bean?.country ?? null} /></View>
        <AppText variant="label" tone={used && !bean ? 'textMuted' : undefined} name>{bean?.name ?? (used ? '使った豆を選ぶ' : '-')}</AppText>
      </View>
      <Fade>
        {!locked && (
          <View>
            {previous !== undefined && (
              <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="前回の味わい" accessibilityValue={{ text: describeTaste(previous) }}
                style={{ marginLeft: row.mark }}>
                <TasteMark value={previous} landing={landing} />
              </View>
            )}
          </View>
        )}
      </Fade>
      <ChooserMark name="choose" shown={!locked} style={{ marginLeft: 'auto', paddingLeft: theme.space.xs }} />
    </ChooserRow>
  );
}

// 豆を選ぶ面。豆の一覧はここだけで、先頭の「-」で豆なしを選べる。下の帯で、豆を足し、絞り込める。絞り込みは、面を閉じると元に戻る。
// 「追加」か行の鉛筆を押すと、面はそのままで中身が豆の欄に替わる。登録を確定するとその豆を選んで閉じ、編集を確定するか豆を消すと、選んでいる豆は変えずに一覧へ戻る。
// 欄から戻るときも閉じるときも、書きかけがあれば確かめ、処理中は動かない。
// used で豆が 1 つもないときに開くと、登録の欄だけを出す。戻る一覧がないので、山形はなく、× で閉じる。
// 上端の行の右には、写真のボタンを置き、編集ではその右に削除のごみ箱を置く。
function BeanSheet({ open, onClose, bean, beans, brews, used, onChoose, onChange }: ChooseBean & { open: boolean; onClose: () => void; used: boolean }) {
  const maxScale = useTheme().maxFontScale.button;
  const form = useBeanForm();
  const { filter, change, reset, shown, focus, bar } = useListFilter({
    items: beans, none: ALL_BEANS, keep: (next) => keepBeanFilter(next, beans), apply: (next) => filterBeans(beans, next),
  });
  const { countries, roasts } = beanChoices(beans, filter?.country ?? null);
  // form は一覧から開いた豆の欄、only は一覧を飛ばして出した登録の欄。どちらで出すかは開くときに決め、登録して閉じる間も変えない。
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
  const removed = (target: Bean) => onChange(beans.filter(({ id }) => id !== target.id), showList);
  const header = (
    <>
      <Header title={editing ? '豆' : '新しい豆'} backLabel="豆の一覧に戻る" busy={form.busy} onBack={page === 'only' ? undefined : () => leave(showList)}>
        <PhotoButton form={form} />
        {editing && <IconButton icon="delete" label="この豆を削除" busy={form.busy} onPress={() => confirmDeleteBean(form, editing, () => removed(editing))} />}
        {page === 'only' && <IconButton icon="close" label="閉じる" busy={form.busy} onPress={close} />}
      </Header>
      <HeaderTip id={editing ? null : 'photo'} icons={page === 'only' ? 2 : 1} />
    </>
  );
  const footer = (
    <ListFooter {...bar} addTip={beans.length === 0 ? 'addBean' : null}
      add={<Button label="追加" accessibilityLabel="豆を追加" onPress={() => { finishTip('addBean'); reset(); write(); }} />}>
      {filter && (
        <>
          <CellRow>
            <SelectField label="生産国" empty="すべて" filters maxScale={maxScale} value={filter.country} mark={filter.country && <CountryFlag country={filter.country} />}
              options={countryOptions.filter(({ value }) => countries.includes(value))} onChange={(country) => change({ ...filter, country })} />
            {/* 深煎りの色は茶色の面に紛れるので、選んだ焙煎度には色の丸を添えない。 */}
            <SelectField label="焙煎度" empty="すべて" filters maxScale={maxScale} value={filter.roast}
              options={roastOptions.filter(({ value }) => roasts.includes(value))} onChange={(roast) => change({ ...filter, roast })} />
          </CellRow>
          <SelectField label="並び順" empty="最近淹れた順" maxScale={maxScale} value={filter.order} options={orderOptions} onChange={(order) => change({ ...filter, order })} />
        </>
      )}
    </ListFooter>
  );
  return (
    <Sheet open={open} onClose={close} onClosed={() => { showList(); reset(); }}>
      {/* 欄は開くたびに作り直し、先頭から見せる。 */}
      <SheetPages next={page !== 'list' && <BeanForm key={form.turn} form={form} header={header} onSaved={save} />}>
        <OptionList title="豆" value={bean && String(bean.id)} emptyLabel="なし" focus={focus} footer={footer}
          options={shown.map((candidate) => ({
            value: String(candidate.id), ...beanRow(candidate, brews),
            action: <IconButton inRow icon="edit" label={`${candidate.name}を編集`} onPress={() => write(candidate)} />,
          }))}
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
