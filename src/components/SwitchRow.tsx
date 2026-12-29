import { Switch, View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';

// 名前と、右端に iOS の標準の切り替えを置く、まとまりの面の行。hint は名前の下に出す文で、読み上げでは切り替えのヒントにする。
export function SwitchRow({ name, hint, value, disabled, onChange }: { name: string; hint?: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  const { colors, size, space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.button, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
      <View style={{ flex: 1, gap: space.hair }}>
        <AppText variant="label" accessible={false}>{name}</AppText>
        {hint !== undefined && <AppText variant="caption" tone="textMuted" accessible={false}>{hint}</AppText>}
      </View>
      <Switch accessibilityLanguage="ja-JP" accessibilityLabel={name} accessibilityHint={hint} trackColor={{ true: colors.primary }} value={value} disabled={disabled}
        onValueChange={onChange} style={{ alignSelf: 'center' }} />
    </View>
  );
}
