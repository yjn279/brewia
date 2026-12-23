import { Pressable, View } from 'react-native';
import type { BrewConditions } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Fade } from './Fade';
import { Icon } from './Icon';
import { conditionFacts, spokenConditions, type ConditionField } from './conditions';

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
  conditions: BrewConditions;
  deltas?: Partial<Record<ConditionField, Delta>>;
  // onPress があると、まとまり全体が条件の調整を開くボタンになる。
  // ないと読むだけになり、調整の印と提案の動きは場所を残したまま薄れて消える。用意と計測中で、数字の位置と全体の高さが変わらない。
  onPress?: () => void;
  disabled?: boolean;
  // fixed は数字・単位・提案の動きの文字を、文字の設定によらず標準の大きさにし、1 行 4 列に収める。計測中に、時計と投目と同じ画面に入れるため。
  fixed?: boolean;
};

// 抽出条件を、項目の印と数字で横に並べる。提案があれば数字の下に動きを示す。大きな文字では折り返す（fixed のときは折り返さない大きさに留める）。
export function ConditionFacts({ conditions, deltas, onPress, disabled = false, fixed = false }: ConditionFactsProps) {
  const theme = useTheme();
  const facts = conditionFacts(conditions);
  const withDeltas = deltas !== undefined && Object.keys(deltas).length > 0;
  const adjustable = onPress !== undefined;
  return (
    <Pressable
      accessibilityRole={adjustable ? 'button' : 'text'}
      accessibilityLanguage="ja-JP"
      accessibilityLabel="抽出条件"
      accessibilityValue={{ text: spokenConditions(conditions) }}
      accessibilityHint={adjustable ? '条件を調整します' : undefined}
      accessibilityState={adjustable ? { disabled } : undefined}
      disabled={adjustable ? disabled : undefined}
      onPress={onPress}
      style={({ pressed }) => ({ gap: theme.space.sm, opacity: pressed && adjustable ? theme.opacity.pressed : theme.opacity.resting })}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: theme.space.lg, columnGap: theme.space.lg }}>
        {facts.map(({ field, value, unit, unset }) => {
          const delta = deltas?.[field];
          return (
            <View key={field} style={{ alignItems: 'center', gap: theme.space.xs }}>
              <View style={{ minHeight: theme.size.icon, justifyContent: 'center' }}><FieldMark field={field} /></View>
              <AppText>
                <AppText variant="figure" tone={unset ? 'textMuted' : 'text'} maxScale={fixed ? 1 : undefined}>{value}</AppText>
                {unit && <AppText variant="caption" tone="textMuted" maxScale={fixed ? 1 : undefined}>{` ${unit}`}</AppText>}
              </AppText>
              {withDeltas && <Fade shown={adjustable} style={{ minHeight: theme.size.icon, justifyContent: 'center' }}>{delta && <DeltaMark delta={delta} fixed={fixed} />}</Fade>}
            </View>
          );
        })}
      </View>
      <Fade shown={adjustable} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: theme.size.touch }}>
        <Icon name="adjust" tone={disabled ? 'disabledText' : 'accent'} />
      </Fade>
    </Pressable>
  );
}
