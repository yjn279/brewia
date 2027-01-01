import { Switch, View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';

type SwitchRowProps = {
  name: string;
  value: boolean;
  onChange: (value: boolean) => void;
  // caption は名前の下に添える文、hint は切り替えの読み上げのヒント。
  caption?: string;
  hint?: string;
};

// まとまりの面に置く、名前と、右端の iOS の標準の切り替えの 1 行。切り替えの読み上げの名前は、行の名前。
export function SwitchRow({ name, value, onChange, caption, hint }: SwitchRowProps) {
  const { colors, size, space } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.button, paddingHorizontal: space.face, paddingVertical: space.sm }}>
      <View style={{ flex: 1 }}>
        <AppText variant="label" accessible={false}>{name}</AppText>
        {caption !== undefined && <AppText variant="caption" tone="textMuted" accessible={false}>{caption}</AppText>}
      </View>
      <Switch accessibilityLanguage="ja-JP" accessibilityLabel={name} accessibilityHint={hint} trackColor={{ true: colors.primary }} value={value}
        onValueChange={onChange} style={{ alignSelf: 'center' }} />
    </View>
  );
}
