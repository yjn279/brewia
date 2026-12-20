import { Pressable, View, useWindowDimensions } from 'react-native';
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

// 縦が濃さ（上が濃い）、横が味の偏り（左が酸味、右が苦味）。1 タップで両軸が決まる。
export function TastePad({ value, onChange, disabled = false }: TastePadProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const description = describeTaste(value);
  const sideLabel = (text: string) => <AppText variant="label" tone="textMuted" style={{ textAlign: 'center' }}>{text}</AppText>;
  const grid = (
    <View style={{ flex: stacked ? undefined : 1, gap: theme.space.xs }}>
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
                  borderRadius: theme.radius.md,
                  borderWidth: center && !selected ? theme.borderWidth.regular : theme.borderWidth.none,
                  borderColor: theme.colors.accent,
                  backgroundColor: selected ? disabled ? theme.colors.disabledText : theme.colors.primary : disabled ? theme.colors.disabledSurface : center ? theme.colors.accentSurface : theme.colors.surfaceMuted,
                  opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
                })}
              >
                {(selected || center) && <View style={{
                  width: theme.size.marker,
                  height: theme.size.marker,
                  borderRadius: theme.radius.full,
                  backgroundColor: selected ? theme.colors.onPrimary : theme.colors.accent,
                }} />}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
  return (
    <View style={{ gap: theme.space.md }}>
      {sideLabel('濃い')}
      {stacked ? grid : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>
          {sideLabel('酸味')}
          {grid}
          {sideLabel('苦味')}
        </View>
      )}
      {sideLabel('薄い')}
      {stacked && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space.sm }}>
          {sideLabel('← 酸味')}
          {sideLabel('苦味 →')}
        </View>
      )}
      <AppText variant="heading" tone={value === null ? 'textMuted' : 'text'} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite" accessibilityLabel={`現在の選択、${description}`}>
        {value === null ? 'タップして記録' : description}
      </AppText>
      {value !== null && <Button label="味わいを未記録に戻す" variant="quiet" disabled={disabled} onPress={() => onChange(null)} />}
    </View>
  );
}
