import { Pressable, View } from 'react-native';
import type { BrewConditions } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { conditionFacts, spokenConditions, type ConditionField } from './conditions';

// 項目の印。挽き目は一義に伝わる記号がないので 1 語で示す。
export function FieldMark({ field }: { field: ConditionField }) {
  if (field === 'grind') return <AppText variant="caption" tone="textMuted" accessibilityElementsHidden>挽き目</AppText>;
  return <Icon name={field} size="small" />;
}

// 提案が示す、項目の数字の動き。
// pending は反映できる差分、applied は反映済み、manual は条件に入らず手元で合わせる差分、blocked はもう動かせないこと。
export type Delta = { direction: 'up' | 'down'; amount: number | null; look: 'pending' | 'applied' | 'manual' | 'blocked' };

function DeltaMark({ delta }: { delta: Delta }) {
  const theme = useTheme();
  const tone = delta.look === 'applied' ? 'textMuted' : 'accent';
  const outlined = delta.look === 'manual' || delta.look === 'blocked';
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: theme.space.xs, paddingHorizontal: theme.space.sm,
      borderRadius: theme.radius.full, borderWidth: theme.borderWidth.regular, borderColor: outlined ? theme.colors.accent : 'transparent',
    }}>
      <Icon name={delta.look === 'blocked' ? 'blocked' : delta.direction} tone={tone} size="small" />
      {delta.look !== 'blocked' && delta.amount !== null && <AppText variant="overline" tone={tone} style={{ fontVariant: ['tabular-nums'] }}>{delta.amount}</AppText>}
    </View>
  );
}

type ConditionFactsProps = {
  conditions: BrewConditions;
  deltas?: Partial<Record<ConditionField, Delta>>;
  // onPress があると、まとまり全体が条件の調整を開くボタンになる。
  onPress?: () => void;
  disabled?: boolean;
};

// 抽出条件を、項目の印と数字で横に並べる。提案があれば数字の下に動きを示す。大きな文字では折り返す。
export function ConditionFacts({ conditions, deltas, onPress, disabled = false }: ConditionFactsProps) {
  const theme = useTheme();
  const facts = conditionFacts(conditions);
  const withDeltas = deltas !== undefined && Object.keys(deltas).length > 0;
  const row = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: theme.space.lg, columnGap: theme.space.lg }}>
      {facts.map(({ field, value, unit, unset }) => {
        const delta = deltas?.[field];
        return (
          <View key={field} style={{ alignItems: 'center', gap: theme.space.xs }}>
            <View style={{ minHeight: theme.size.icon, justifyContent: 'center' }}><FieldMark field={field} /></View>
            <AppText>
              <AppText variant="figure" tone={unset ? 'textMuted' : 'text'}>{value}</AppText>
              {unit && <AppText variant="caption" tone="textMuted">{` ${unit}`}</AppText>}
            </AppText>
            {withDeltas && <View style={{ minHeight: theme.size.icon, justifyContent: 'center' }}>{delta && <DeltaMark delta={delta} />}</View>}
          </View>
        );
      })}
    </View>
  );
  if (!onPress) {
    return <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="抽出条件" accessibilityValue={{ text: spokenConditions(conditions) }}>{row}</View>;
  }
  const pours = conditions.pours.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel="抽出条件"
      accessibilityValue={{ text: pours > 0 ? `${spokenConditions(conditions)}、注湯の手順 ${pours} 回` : spokenConditions(conditions) }}
      accessibilityHint="条件を調整します"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ gap: theme.space.sm, opacity: pressed ? theme.opacity.pressed : theme.opacity.resting })}
    >
      {row}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.lg, minHeight: theme.size.touch }}>
        {pours > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.xs }}>
            <Icon name="pours" size="small" />
            <AppText variant="number" tone="textMuted">{pours}</AppText>
          </View>
        )}
        <Icon name="adjust" tone={disabled ? 'disabledText' : 'accent'} />
      </View>
    </Pressable>
  );
}
