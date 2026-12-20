import { View } from 'react-native';
import type { BrewConditions } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { conditionFacts } from './conditions';

// 抽出条件を、数を主役にして横に並べる。単位と項目名は小さく控えめにする。大きな文字では折り返す。
export function ConditionFacts({ conditions }: { conditions: BrewConditions }) {
  const theme = useTheme();
  const facts = conditionFacts(conditions);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={facts.map(({ label, spokenValue }) => `${label} ${spokenValue}`).join('、')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: theme.space.lg, columnGap: theme.space.lg }}
    >
      {facts.map(({ label, value, unit }) => (
        <View key={label} style={{ alignItems: 'center', gap: theme.space.xs }}>
          <AppText>
            <AppText variant="figure" tone={value === '—' ? 'textMuted' : 'text'}>{value}</AppText>
            {unit && <AppText variant="caption" tone="textMuted">{` ${unit}`}</AppText>}
          </AppText>
          <AppText variant="caption" tone="textMuted">{label}</AppText>
        </View>
      ))}
    </View>
  );
}
