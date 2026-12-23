import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Fade } from './Fade';
import { Icon } from './Icon';
import { NumberField } from './NumberField';
import { conditionFields, validateConditions, type ConditionField, type ConditionsForm } from './conditions';

// 条件の項目の印。数字の上で意味が取れる大きさと濃さにする。scale は欄の名前と並べるときの、名前の文字の倍率。
export function FieldMark({ field, scale }: { field: ConditionField; scale?: number }) {
  return <Icon name={field} size="field" tone="text" scale={scale} />;
}

// 提案が示す、項目の数字の動き。value は矢印に添える数字で、示さないときは null。
// pending は反映できる変更で、いまの欄の値から見た向きと、反映したあとの値を添える。applied は反映済みで、欄の値が置き換わったので何も出さない。
// manual は条件に入らず手元で合わせる変更で、変える量を添える。blocked はもう動かせないこと。
export type Delta = { direction: 'up' | 'down'; value: string | null; look: 'pending' | 'applied' | 'manual' | 'blocked' };

// 強調色の矢印と数字。手元で合わせる変更と、もう動かせないことは輪郭で囲む。読み上げは項目の名前と、変わったあとの値への向きか変え方。
function DeltaMark({ delta, name, unit, fixed }: { delta: Delta; name: string; unit: string; fixed: boolean }) {
  const theme = useTheme();
  const outlined = delta.look === 'manual' || delta.look === 'blocked';
  const amount = delta.value === null ? '' : ` ${delta.value} ${unit}`;
  const spoken = delta.look === 'blocked' ? 'これ以上動かせない'
    : delta.look === 'manual' ? `${delta.direction === 'up' ? '増やす' : '減らす'}${amount}`
    : `${amount.trim()} に${delta.direction === 'up' ? '上げる' : '下げる'}`;
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`${name}の提案`} accessibilityValue={{ text: spoken }} style={{
      flexDirection: 'row', alignItems: 'center', gap: theme.space.xs, paddingHorizontal: theme.space.sm,
      borderRadius: theme.radius.full, borderWidth: theme.borderWidth.regular, borderColor: outlined ? theme.colors.accent : 'transparent',
    }}>
      <Icon name={delta.look === 'blocked' ? 'blocked' : delta.direction} tone="accent" size="field" />
      {delta.value !== null && <AppText variant="label" tone="accent" maxScale={fixed ? 1 : undefined} style={{ fontVariant: ['tabular-nums'] }}>{delta.value}</AppText>}
    </View>
  );
}

type ConditionFactsProps = {
  form: ConditionsForm;
  // deltas があると、数字の下に提案の動きの行を持つ。動きを出さない項目も、行の高さは残す。
  deltas?: Partial<Record<ConditionField, Delta>>;
  // onChange があると、4 つの数字がその場で書き換えられる欄になり、誤りのある欄は輪郭が危険色になる。
  // ないと読むだけの数字になり、提案の動きは場所を残したまま薄れて消える。どちらでも、数字の位置と全体の高さは変わらない。
  onChange?: (field: ConditionField, value: string) => void;
  // fixed は数字・単位・提案の動きの文字を、文字の設定によらず標準の大きさにし、1 行 4 列に収める。計測中に、時計と投目と同じ画面に入れるため。
  fixed?: boolean;
};

// 抽出条件を、項目の印と数字で横に並べる。項目の名前は数字の読み上げに持たせる。提案があれば数字の下に動きを示す。
// 提案を反映すると、反映した項目は動きが薄れて消え、欄の輪郭が一瞬だけ強調色になる。動きの行の高さは残す。
// 大きな文字では折り返す（fixed のときは折り返さない大きさに留める）。
export function ConditionFacts({ form, deltas, onChange, fixed = false }: ConditionFactsProps) {
  const theme = useTheme();
  const editable = onChange !== undefined;
  const result = editable ? validateConditions(form) : null;
  const errors = result && !result.valid ? result.errors : {};
  const withDeltas = deltas !== undefined;
  const maxScale = fixed ? 1 : undefined;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: theme.space.lg, columnGap: theme.space.xs }}>
      {conditionFields.map(({ field, name, label, unit }) => {
        const delta = deltas?.[field];
        const applied = delta?.look === 'applied';
        return (
          <View key={field} style={{ alignItems: 'center', gap: theme.space.xs }}>
            <View style={{ minHeight: theme.size.icon, justifyContent: 'center' }}><FieldMark field={field} /></View>
            {/* 挽き目は 2 桁まで、ほかは 3 桁までの幅にして、標準の文字で 4 つを 1 行に収める。 */}
            <NumberField label={label} value={form[field]} unit={unit} editable={editable} onChangeText={(value) => onChange?.(field, value)}
              error={errors[field]} digits={field === 'grind' ? 2 : 3} maxScale={maxScale} flash={applied} />
            {withDeltas && (
              <Fade shown={editable && !applied} style={{ minHeight: theme.size.icon, justifyContent: 'center' }}>
                {delta && <DeltaMark delta={delta} name={name} unit={unit} fixed={fixed} />}
              </Fade>
            )}
          </View>
        );
      })}
    </View>
  );
}
