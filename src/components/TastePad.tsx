import { Pressable, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './Icon';
import { describeTaste, tasteFromCell, TASTE_GRID_SIZE, type TasteValue } from './taste';

type TastePadProps = {
  // label は図のまとまりの読み上げの名前。
  label: string;
  value: TasteValue | null;
  onChange: (value: TasteValue | null) => void;
  disabled?: boolean;
  // compact はタイマー画面に置く小さめの図。clearable は記録済みのとき、未記録に戻すボタンを出す。
  compact?: boolean;
  clearable?: boolean;
};

const indices = Array.from({ length: TASTE_GRID_SIZE }, (_, index) => index);

const sameTaste = (value: TasteValue | null, taste: TasteValue) => value?.strength === taste.strength && value.bias === taste.bias;

// 味わいの図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味、右が苦味）。
// 十字の線が軸、9 つの点が位置、中央の輪が「ちょうどいい」、塗った丸が選んだ位置。1 タップで両軸が決まる。
// 選んだ位置の言葉は画面に出さず、まとまりの読み上げの値で伝える。
export function TastePad({ label, value, onChange, disabled = false, compact = false, clearable = false }: TastePadProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const description = describeTaste(value);
  const axis = (text: string) => <AppText variant="overline" tone="textMuted" style={{ textAlign: 'center' }}>{text}</AppText>;
  const line = { position: 'absolute', backgroundColor: theme.colors.divider } as const;
  const plot = (
    <View style={{ flex: 1, maxWidth: compact ? theme.size.tastePadCompact : theme.size.tastePad, aspectRatio: 1, borderRadius: theme.radius.md, backgroundColor: theme.colors.surface }}>
      <View accessible={false} style={[line, { left: theme.space.lg, right: theme.space.lg, top: '50%', height: theme.borderWidth.regular }]} />
      <View accessible={false} style={[line, { top: theme.space.lg, bottom: theme.space.lg, left: '50%', width: theme.borderWidth.regular }]} />
      {indices.map((row) => (
        <View key={row} style={{ flex: 1, flexDirection: 'row' }}>
          {indices.map((column) => {
            const taste = tasteFromCell(row, column);
            const selected = sameTaste(value, taste);
            const center = taste.strength === 0 && taste.bias === 0;
            const mark = selected
              ? { width: theme.size.tasteMark, height: theme.size.tasteMark, backgroundColor: disabled ? theme.colors.disabledText : theme.colors.primary }
              : center
                ? { width: theme.size.tasteRing, height: theme.size.tasteRing, borderWidth: theme.borderWidth.regular, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }
                : { width: theme.size.tasteDot, height: theme.size.tasteDot, backgroundColor: theme.colors.border };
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
                  flex: 1, minWidth: theme.size.tasteCell, minHeight: theme.size.tasteCell, alignItems: 'center', justifyContent: 'center',
                  opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
                })}
              >
                <View style={[{ borderRadius: theme.radius.full }, mark]} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
  const clear = clearable && value !== null;
  return (
    <View accessibilityLabel={label} accessibilityValue={{ text: `現在の選択、${description}` }} accessibilityLanguage="ja-JP">
      <View style={{ alignItems: 'center', gap: theme.space.sm }}>
        {axis('濃い')}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch', gap: theme.space.sm }}>
          {!stacked && axis('酸味')}
          {plot}
          {!stacked && axis('苦味')}
        </View>
        {/* 未記録に戻すボタンは「薄い」の行の右端に置き、図の中心をずらさない。 */}
        <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', minHeight: clearable ? theme.size.touch : undefined }}>
          <View style={{ flex: 1 }} />
          {axis('薄い')}
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            {clear && <IconButton icon="clear" label="味わいを未記録に戻す" tone="textMuted" disabled={disabled} onPress={() => onChange(null)} />}
          </View>
        </View>
        {stacked && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', gap: theme.space.sm }}>
            {axis('← 酸味')}
            {axis('苦味 →')}
          </View>
        )}
      </View>
    </View>
  );
}

// 一覧で使う小さな味わいの図。選んだ位置の点だけを強調色にする。
// 未記録は、選んだ点のない図の右上に強調色の小さな点を添え、「ちょうどいい」（中央が強調色）と見分ける。読み上げは置かれた場所のラベルが担う。
export function TasteGlyph({ value }: { value: TasteValue | null }) {
  const theme = useTheme();
  const dot = { width: theme.size.glyphDot, height: theme.size.glyphDot, borderRadius: theme.radius.full };
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: theme.space.xs, padding: theme.space.sm }}>
      {value === null && <View style={[dot, { position: 'absolute', top: theme.space.none, right: theme.space.none, backgroundColor: theme.colors.accent }]} />}
      {indices.map((row) => (
        <View key={row} style={{ flexDirection: 'row', gap: theme.space.xs }}>
          {indices.map((column) => {
            const selected = sameTaste(value, tasteFromCell(row, column));
            return <View key={column} style={[dot, { backgroundColor: selected ? theme.colors.accent : theme.colors.faint }]} />;
          })}
        </View>
      ))}
    </View>
  );
}
