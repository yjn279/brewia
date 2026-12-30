import { useState, type ComponentProps } from 'react';
import { Keyboard, View, useWindowDimensions } from 'react-native';
import { AppText, beanRow, Button, CellRow, confirmDiscard, CountryFlag, CountryMark, Fade, Header, HeaderTip, IconButton, ListFooter, OptionList, RowChoice, RowMark, SelectField, Sheet, SheetPages, TasteMark, useListFilter } from '@/components';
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

// 使う豆の行の、豆の側。生産国の国旗（豆なしと、生産国のない豆は、うすい豆のアイコン）と豆の名前（大きな文字でも 2 行まで。豆なしは「-」）を出し、押すと豆を選ぶ面が下から出る。
// previous は、名前の後ろに小さな印で添える前回の自分の味わい（null は未記録）。前回の抽出がなければ渡さない。landing はその印へ丸が飛んでくるとき。locked は選び直せない間。
// followed は右にプリセットが並ぶときで、山形はプリセットの側だけに出す。
export function BeanChooser({ previous, landing, disabled, locked = false, followed = false, ...choice }: ChooseBean & {
  previous?: Taste | null; landing?: ComponentProps<typeof TasteMark>['landing']; disabled?: boolean; locked?: boolean; followed?: boolean;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const gaps = width < theme.layout.narrowWidth ? theme.beanRow.narrow : theme.beanRow.wide;
  const { bean } = choice;
  return (
    <RowChoice label="使う豆" spoken={bean ? [bean.name, bean.roaster, bean.country && countryOf(bean.country).label].filter(Boolean).join('、') : 'なし'} disabled={disabled} locked={locked}
      start={gaps.edge} end={followed ? gaps.before : gaps.edge} sheet={(state) => <BeanSheet {...state} {...choice} />}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: gaps.name }}>
        <View><CountryMark country={bean?.country ?? null} /></View>
        <AppText variant="label" oneLine name maxLines={2} adjustsFontSizeToFit minimumFontScale={theme.beanRow.nameFit}>{bean?.name ?? '-'}</AppText>
      </View>
      <Fade>
        {!locked && (
          <View>
            {previous !== undefined && (
              <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="前回の味わい" accessibilityValue={{ text: describeTaste(previous) }}
                style={{ marginLeft: gaps.mark }}>
                <TasteMark value={previous} landing={landing} />
              </View>
            )}
          </View>
        )}
      </Fade>
      {!followed && <RowMark name="choose" shown={!locked} style={{ marginLeft: 'auto', paddingLeft: theme.space.sm }} />}
    </RowChoice>
  );
}

// 豆を選ぶ面。豆の一覧はここだけで、先頭の「-」で豆なしを選べる。下の帯で、豆を足し、絞り込める。絞り込みは、面を閉じると元に戻る。
// 「追加」か行の鉛筆を押すと、面はそのままで中身が豆の欄に替わる。登録を確定するとその豆を選んで閉じ、編集を確定するか豆を消すと、選んでいる豆は変えずに一覧へ戻る。
// 欄から戻るときも閉じるときも、書きかけがあれば確かめ、処理中は動かない。
function BeanSheet({ open, onClose, bean, beans, brews, onChoose, onChange }: ChooseBean & { open: boolean; onClose: () => void }) {
  const maxScale = useTheme().maxFontScale.button;
  const form = useBeanForm();
  const { filter, change, reset, shown, focus, bar } = useListFilter({
    items: beans, none: ALL_BEANS, keep: (next) => keepBeanFilter(next, beans), apply: (next) => filterBeans(beans, next),
  });
  const { countries, roasts } = beanChoices(beans, filter?.country ?? null);
  const [writing, setWriting] = useState(false);
  const write = (target?: Bean) => { form.start(target); setWriting(true); };
  const showList = () => { form.start(); setWriting(false); };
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
      <Header title={editing ? '豆' : '新しい豆'} backLabel="豆の一覧に戻る" busy={form.busy} onBack={() => leave(showList)}>
        <PhotoButton form={form} />
        <IconButton icon="close" label="閉じる" busy={form.busy} onPress={close} />
      </Header>
      <HeaderTip id={editing ? null : 'photo'} />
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
      <SheetPages next={writing && <BeanForm key={form.turn} form={form} header={header} onSaved={save} onDelete={remove} />}>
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
