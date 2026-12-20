import { View } from 'react-native';
import type { BrewConditions } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { conditionFacts } from './conditions';

// 抽出条件を、項目名の上に値を置いた横並びで見せる。大きな文字では折り返す。
export function ConditionFacts({ conditions }: { conditions: BrewConditions }) {
  const theme = useTheme();
  const facts = conditionFacts(conditions);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={facts.map(({ label, value }) => `${label} ${value === '—' ? '未設定' : value}`).join('、')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: theme.space.md, columnGap: theme.space.lg }}
    >
      {facts.map(({ label, value }) => (
        <View key={label} style={{ alignItems: 'center', gap: theme.space.xs }}>
          <AppText variant="number">{value}</AppText>
          <AppText variant="caption" tone="textMuted">{label}</AppText>
        </View>
      ))}
    </View>
  );
}
