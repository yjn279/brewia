import type { Bean } from '@/domain/types';
import { AppText } from './AppText';
import { CellGroup } from './Cell';
import { beanRow } from './ChoiceMark';
import { ChoiceCell } from './SelectField';

// 使う豆の面。豆の名前（大きな文字でも 2 行まで。豆なしは「-」）を出し、押すと豆の一覧が下から出る。行は豆の一覧と同じで、先頭の「-」で豆なしを選べる。
// locked は選び直せない間。
export function BeanChooser({ bean, beans, onChoose, disabled, locked }: {
  bean: Bean | null; beans: readonly Bean[]; onChoose: (bean: Bean | null) => void; disabled?: boolean; locked?: boolean;
}) {
  return (
    <CellGroup>
      <ChoiceCell
        label="使う豆"
        title="豆"
        spoken={bean ? [bean.name, bean.roaster].filter(Boolean).join('、') : 'なし'}
        value={bean ? String(bean.id) : null}
        options={beans.map((candidate) => ({ value: String(candidate.id), ...beanRow(candidate) }))}
        emptyLabel="なし"
        disabled={disabled}
        locked={locked}
        onChoose={(id) => {
          const chosen = id === null ? null : beans.find((candidate) => String(candidate.id) === id);
          if (chosen === undefined) throw new Error('選択した豆が見つかりません。');
          onChoose(chosen);
        }}
      >
        <AppText variant="label" oneLine name maxLines={2}>{bean?.name ?? '-'}</AppText>
      </ChoiceCell>
    </CellGroup>
  );
}
