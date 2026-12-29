import { Switch, View } from 'react-native';
import type { Gear } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellGroup } from './Cell';

// hint は、持っていないときのやり方。
const rows: readonly { tool: keyof Gear; name: string; hint: string }[] = [
  { tool: 'grinder', name: 'ミル', hint: 'なければ、お店で「ペーパードリップ用に」と頼むと、挽いてもらえます。' },
  { tool: 'thermometer', name: '温度計か、温度を決められるケトル', hint: 'なければ、沸騰してから 1 分ほど待って注ぎます。' },
];

// 持っている道具の 2 つの行。右端の、iOS の標準の切り替えで答える。hints なら、持っていないときのやり方を、オンでもオフでも名前の下に出す。
export function GearSwitches({ gear, hints = false, onChange }: { gear: Gear; hints?: boolean; onChange: (gear: Gear) => void }) {
  const { colors, size, space } = useTheme();
  return (
    <CellGroup>
      {rows.map(({ tool, name, hint }) => (
        <View key={tool} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.button, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <View style={{ flex: 1, gap: space.hair }}>
            <AppText variant="label" accessible={false}>{name}</AppText>
            {hints && <AppText variant="caption" tone="textMuted" accessible={false}>{hint}</AppText>}
          </View>
          <Switch accessibilityLanguage="ja-JP" accessibilityLabel={name} accessibilityHint={hints ? hint : undefined} trackColor={{ true: colors.primary }} value={gear[tool]}
            onValueChange={(owned) => onChange({ ...gear, [tool]: owned })} style={{ alignSelf: 'center' }} />
        </View>
      ))}
    </CellGroup>
  );
}
