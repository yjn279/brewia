import type { ComponentProps } from 'react';
import { View } from 'react-native';
import type { Bean, Brew, Taste } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellGroup } from './Cell';
import { beanRow } from './ChoiceMark';
import { ChoiceCell } from './SelectField';
import { describeTaste } from './taste';
import { TasteMark } from './TasteMap';

// 使う豆の面。豆の名前（大きな文字でも 2 行まで。豆なしは「-」）を出し、押すと豆の一覧が下から出る。行は豆の一覧と同じで（brews はその前回の味わいを引く、すべての抽出）、先頭の「-」で豆なしを選べる。
// previous は、右端に小さな印で添える前回の自分の味わい（null は未記録）。前回の抽出がなければ渡さない。landing はその印へ粒が飛んでくるとき。locked は選び直せない間。
export function BeanChooser({ bean, beans, brews, previous, landing, onChoose, disabled, locked }: {
  bean: Bean | null; beans: readonly Bean[]; brews: readonly Brew[]; previous?: Taste | null; landing?: ComponentProps<typeof TasteMark>['landing']; onChoose: (bean: Bean | null) => void; disabled?: boolean; locked?: boolean;
}) {
  const theme = useTheme();
  return (
    <CellGroup>
      <ChoiceCell
        label="使う豆"
        title="豆"
        name="豆"
        spoken={bean ? [bean.name, bean.roaster].filter(Boolean).join('、') : 'なし'}
        value={bean ? String(bean.id) : null}
        options={beans.map((candidate) => ({ value: String(candidate.id), ...beanRow(candidate, brews) }))}
        emptyLabel="なし"
        trailing={previous !== undefined && (
          <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="前回の味わい" accessibilityValue={{ text: describeTaste(previous) }}
            style={{ marginLeft: theme.space.sm }}>
            <TasteMark value={previous} landing={landing} />
          </View>
        )}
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
