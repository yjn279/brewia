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

// 提案が示す、項目の数字の動き。
// pending は反映できる差分、applied は反映済み、manual は条件に入らず手元で合わせる差分、blocked はもう動かせないこと。
// 反映済みは控えめな色で小さく、それ以外は強調色で一段大きく示す。
export type Delta = { direction: 'up' | 'down'; amount: number | null; look: 'pending' | 'applied' | 'manual' | 'blocked' };

function DeltaMark({ delta, fixed }: { delta: Delta; fixed: boolean }) {
  const theme = useTheme();
  const applied = delta.look === 'applied';
  const tone = applied ? 'textMuted' : 'accent';
  const outlined = delta.look === 'manual' || delta.look === 'blocked';
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: theme.space.xs, paddingHorizontal: theme.space.sm,
      borderRadius: theme.radius.full, borderWidth: theme.borderWidth.regular, borderColor: outlined ? theme.colors.accent : 'transparent',
    }}>
      <Icon name={delta.look === 'blocked' ? 'blocked' : delta.direction} tone={tone} size={applied ? 'small' : 'field'} />
      {delta.look !== 'blocked' && delta.amount !== null && <AppText variant={applied ? 'overline' : 'label'} tone={tone} maxScale={fixed ? 1 : undefined} style={{ fontVariant: ['tabular-nums'] }}>{delta.amount}</AppText>}
    </View>
  );
}

type ConditionFactsProps = {
  form: ConditionsForm;
  deltas?: Partial<Record<ConditionField, Delta>>;
  // onChange があると、4 つの数字がその場で書き換えられる欄になり、誤りのある欄は輪郭が危険色になる。
  // ないと読むだけの数字になり、提案の動きは場所を残したまま薄れて消える。どちらでも、数字の位置と全体の高さは変わらない。
  onChange?: (field: ConditionField, value: string) => void;
  // fixed は数字・単位・提案の動きの文字を、文字の設定によらず標準の大きさにし、1 行 4 列に収める。計測中に、時計と投目と同じ画面に入れるため。
  fixed?: boolean;
};

// 抽出条件を、項目の印と数字で横に並べる。項目の名前は数字の読み上げに持たせる。提案があれば数字の下に動きを示す。
// 大きな文字では折り返す（fixed のときは折り返さない大きさに留める）。
export function ConditionFacts({ form, deltas, onChange, fixed = false }: ConditionFactsProps) {
  const theme = useTheme();
  const editable = onChange !== undefined;
  const result = editable ? validateConditions(form) : null;
  const errors = result && !result.valid ? result.errors : {};
  const withDeltas = deltas !== undefined && Object.keys(deltas).length > 0;
  const maxScale = fixed ? 1 : undefined;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: theme.space.lg, columnGap: theme.space.xs }}>
      {conditionFields.map(({ field, label, unit }) => {
        const delta = deltas?.[field];
        return (
          <View key={field} style={{ alignItems: 'center', gap: theme.space.xs }}>
            <View style={{ minHeight: theme.size.icon, justifyContent: 'center' }}><FieldMark field={field} /></View>
            {/* 挽き目は 2 桁まで、ほかは 3 桁までの幅にして、標準の文字で 4 つを 1 行に収める。 */}
            <NumberField label={label} value={form[field]} unit={unit} editable={editable} onChangeText={(value) => onChange?.(field, value)}
              error={errors[field]} digits={field === 'grind' ? 2 : 3} maxScale={maxScale} />
            {withDeltas && <Fade shown={editable} style={{ minHeight: theme.size.icon, justifyContent: 'center' }}>{delta && <DeltaMark delta={delta} fixed={fixed} />}</Fade>}
          </View>
        );
      })}
    </View>
  );
}
