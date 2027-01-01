import { Switch, View } from 'react-native';
import type { Gear } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellGroup } from './Cell';

const rows: readonly { tool: keyof Gear; name: string; hint: string }[] = [
  { tool: 'grinder', name: 'ミル', hint: 'なければ、お店で「ペーパードリップ用に」と頼むと、挽いてもらえます。' },
  { tool: 'thermometer', name: '温度計か、温度を決められるケトル', hint: 'なければ、沸騰してから 1 分ほど待って注ぎます。' },
];

// 持っている道具の 2 つの行。右端の、iOS の標準の切り替えで答える。切り替えの読み上げの名前は、行の名前。
// hints は、持っていないときのやり方を名前の下に添えるか。添えた文は、切り替えの読み上げのヒントになる。
export function GearSwitches({ gear, onChange, hints = false }: { gear: Readonly<Gear>; onChange: (gear: Gear) => void; hints?: boolean }) {
  const { colors, size, space } = useTheme();
  return (
    <CellGroup>
      {rows.map(({ tool, name, hint }) => (
        <View key={tool} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.button, paddingHorizontal: space.face, paddingVertical: space.sm }}>
          <View style={{ flex: 1 }}>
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
