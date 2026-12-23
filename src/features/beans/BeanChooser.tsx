import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import { AppText, BackBar, beanRow, Button, CellGroup, ChoiceCell, confirmDiscard, IconButton, OptionList, Sheet, TasteMark } from '@/components';
import { describeTaste } from '@/components/taste';
import type { Bean, Brew, Taste } from '@/domain/types';
import { useTheme } from '@/theme';
import { BeanForm, useBeanForm } from './BeanForm';

// brews はすべての抽出で、行の前回の味わいを引く。
// onChoose の beans は、選んだ豆を含む豆の一覧。選ぶ面で登録した豆は、渡された一覧の先頭（いちばん新しい豆の位置）に加わっている。
type ChooseBean = { bean: Bean | null; beans: Bean[]; brews: readonly Brew[]; onChoose: (bean: Bean | null, beans: Bean[]) => void };

// 使う豆の面。豆の名前（大きな文字でも 2 行まで。豆なしは「-」）を出し、押すと豆を選ぶ面が下から出る。
// previous は、右端に小さな印で添える前回の自分の味わい（null は未記録）。前回の抽出がなければ渡さない。landing はその印へ粒が飛んでくるとき。locked は選び直せない間。
export function BeanChooser({ previous, landing, disabled, locked, ...choice }: ChooseBean & {
  previous?: Taste | null; landing?: ComponentProps<typeof TasteMark>['landing']; disabled?: boolean; locked?: boolean;
}) {
  const theme = useTheme();
  const { bean } = choice;
  return (
    <CellGroup>
      <ChoiceCell label="使う豆" name="豆" spoken={bean ? [bean.name, bean.roaster].filter(Boolean).join('、') : 'なし'} disabled={disabled} locked={locked}
        trailing={previous !== undefined && (
          <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="前回の味わい" accessibilityValue={{ text: describeTaste(previous) }}
            style={{ marginLeft: theme.space.sm }}>
            <TasteMark value={previous} landing={landing} />
          </View>
        )}
        sheet={(state) => <BeanSheet {...state} {...choice} />}>
        <AppText variant="label" oneLine name maxLines={2}>{bean?.name ?? '-'}</AppText>
      </ChoiceCell>
    </CellGroup>
  );
}

// 豆を選ぶ面。行と並びは豆の一覧と同じで、先頭の「-」で豆なしを選べる。
// 「追加」を押すと、面はそのままで中身が豆の登録に替わり、保存するとその豆を選んで閉じる。登録から戻るときも閉じるときも、書きかけがあれば確かめ、保存中は動かない。
function BeanSheet({ open, onClose, bean, beans, brews, onChoose }: ChooseBean & { open: boolean; onClose: () => void }) {
  const theme = useTheme();
  const form = useBeanForm();
  const [adding, setAdding] = useState(false);
  const showList = () => { form.reset(); setAdding(false); };
  const leave = (then: () => void) => {
    if (form.busy) return;
    if (form.changed) confirmDiscard(theme.scheme, then);
    else then();
  };
  const close = () => leave(onClose);
  const choose: ChooseBean['onChoose'] = (chosen, all) => { onChoose(chosen, all); onClose(); };
  // 一覧と入れ替わっても閉じるボタンの高さが変わらないように、上の余白を一覧の見出しとそろえる。
  const header = (
    <View style={{ marginTop: theme.space.sm }}>
      <BackBar label="豆の一覧に戻る" busy={form.busy} onBack={() => leave(showList)} action={<IconButton icon="close" label="閉じる" busy={form.busy} onPress={close} />} />
    </View>
  );
  return (
    <Sheet open={open} onClose={close} onClosed={showList}>
      {adding ? <BeanForm form={form} header={header} onSaved={(added) => choose(added, [added, ...beans])} /> : (
        <OptionList title="豆" value={bean && String(bean.id)} options={beans.map((candidate) => ({ value: String(candidate.id), ...beanRow(candidate, brews) }))} emptyLabel="なし"
          footer={<Button label="追加" accessibilityLabel="豆を追加" onPress={() => setAdding(true)} />}
          onClose={onClose}
          onChoose={(id) => {
            const chosen = id === null ? null : beans.find((candidate) => String(candidate.id) === id);
            if (chosen === undefined) throw new Error('選択した豆が見つかりません。');
            choose(chosen, beans);
          }} />
      )}
    </Sheet>
  );
}
