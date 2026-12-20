import { Pressable, View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { describeTaste, tasteFromCell, TASTE_GRID_SIZE, type TasteValue } from './taste';

export type TastePadProps = {
  value: TasteValue | null;
  onChange: (value: TasteValue | null) => void;
  disabled?: boolean;
};

const indices = Array.from({ length: TASTE_GRID_SIZE }, (_, index) => index);

export function TastePad({ value, onChange, disabled = false }: TastePadProps) {
  const theme = useTheme();
  const description = describeTaste(value);
  return (
    <View style={{ gap: theme.space.md }}>
      <AppText variant="heading" accessibilityRole="header">味わい</AppText>
      <AppText variant="caption" tone="textMuted">上ほど濃く、下ほど薄い。左ほど酸味、右ほど苦味。真ん中はどちらもちょうどいい。</AppText>
      <AppText variant="label" style={{ textAlign: 'center' }}>濃い +2</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: theme.space.sm }}>
        <AppText variant="caption" tone="textMuted">酸味 −2</AppText>
        <AppText variant="caption" tone="textMuted">苦味 +2</AppText>
      </View>
      <View style={{ gap: theme.space.xs }}>
        {indices.map((row) => (
          <View key={row} style={{ flexDirection: 'row', gap: theme.space.xs }}>
            {indices.map((column) => {
              const taste = tasteFromCell(row, column);
              const selected = value?.strength === taste.strength && value.bias === taste.bias;
              const center = taste.strength === 0 && taste.bias === 0;
              return (
                <Pressable
                  key={column}
                  accessibilityRole="button"
                  accessibilityLanguage="ja-JP"
                  accessibilityLabel={describeTaste(taste)}
                  accessibilityHint="濃さと味の偏りを同時に記録します"
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => onChange(taste)}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: theme.size.tasteCell,
                    aspectRatio: 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.radius.sm,
                    borderWidth: center || selected ? theme.borderWidth.selected : theme.borderWidth.regular,
                    borderColor: selected ? theme.colors.accent : theme.colors.border,
                    backgroundColor: disabled ? theme.colors.disabledSurface : selected ? theme.colors.accent : theme.colors.surface,
                    opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
                  })}
                >
                  {(selected || center) && <View style={{
                    width: theme.size.marker,
                    height: theme.size.marker,
                    borderRadius: theme.radius.full,
                    borderWidth: theme.borderWidth.selected,
                    borderColor: selected && !disabled ? theme.colors.onAccent : theme.colors.textMuted,
                    backgroundColor: selected ? disabled ? theme.colors.disabledText : theme.colors.onAccent : theme.colors.surface,
                  }} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <AppText variant="label" style={{ textAlign: 'center' }}>薄い −2</AppText>
      <AppText accessibilityLiveRegion="polite" accessibilityLabel={`現在の選択、${description}`}>現在の選択：{description}</AppText>
      {value !== null && <Button label="味わいを未記録に戻す" variant="quiet" disabled={disabled} onPress={() => onChange(null)} />}
    </View>
  );
}
