import { Switch, View } from 'react-native';
import type { Gear } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellGroup } from './Cell';

const rows: readonly { tool: keyof Gear; name: string }[] = [
  { tool: 'grinder', name: 'ミル' },
  { tool: 'thermometer', name: '温度計か、温度を決められるケトル' },
];

// 持っている道具の 2 つの行。右端の、iOS の標準の切り替えで答える。切り替えの読み上げの名前は、行の名前。
export function GearSwitches({ gear, onChange }: { gear: Readonly<Gear>; onChange: (gear: Gear) => void }) {
  const { colors, size, space } = useTheme();
  return (
    <CellGroup>
      {rows.map(({ tool, name }) => (
        <View key={tool} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.button, paddingHorizontal: space.face, paddingVertical: space.sm }}>
          <AppText variant="label" accessible={false} style={{ flex: 1 }}>{name}</AppText>
          <Switch accessibilityLanguage="ja-JP" accessibilityLabel={name} trackColor={{ true: colors.primary }} value={gear[tool]}
            onValueChange={(owned) => onChange({ ...gear, [tool]: owned })} style={{ alignSelf: 'center' }} />
        </View>
      ))}
    </CellGroup>
  );
}
