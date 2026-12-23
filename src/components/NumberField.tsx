import { useEffect, useRef, useState } from 'react';
import { TextInput, View, useWindowDimensions, type TextInputInstance, type TextInputProps, type TextStyle } from 'react-native';
import type { InputIssue } from '@/domain/types';
import { useTheme, type TypographyName } from '../theme';
import { AppText } from './AppText';
import { useScreenFocus } from './Screen';

// 等幅の数字 1 桁の幅の、文字の大きさに対する比。
const DIGIT_WIDTH = 0.62;

type NumberFieldProps = {
  // label は読み上げの名前。画面には出さない（呼び出し元がアイコンなどで項目を示す）。
  label: string;
  value: string;
  // unit は数字の右に小さく出す単位。
  unit?: string;
  // editable が false なら読むだけの数字になる。数字の位置と高さは書き換えられるときと同じで、欄の地と輪郭は場所を残して見えなくなる。未入力は「-」。
  editable: boolean;
  onChangeText: (value: string) => void;
  // error は入力した値の誤り。輪郭を危険色にし、欄の読み上げのヒントで告げる。
  error?: InputIssue;
  inputMode?: Extract<TextInputProps['inputMode'], 'decimal' | 'numeric'>;
  // variant は数字の文字の種類。digits は欄に収める数字の桁数。maxScale は拡大の上限を、文字の種類ごとの上限に代えて決めるとき。
  variant?: TypographyName;
  digits?: number;
  maxScale?: number;
};

// 1 つの数字を、その場で数字のキーボードで書き換える欄。空欄は空のまま。押した位置によらず、値の末尾から続けて書ける。
export function NumberField({ label, value, unit, editable, onChangeText, error, inputMode = 'decimal', variant = 'figure', digits = 3, maxScale }: NumberFieldProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const reportFocus = useScreenFocus();
  const input = useRef<TextInputInstance>(null);
  // 入力中であることを Screen に伝える。入力中のまま欄が消えると onBlur は届かないので、後始末で入力の終わりを伝える。
  useEffect(() => {
    if (!focused) return;
    reportFocus(true);
    return () => reportFocus(false);
  }, [focused, reportFocus]);
  const unset = !editable && value === '';
  // 1 行の欄に行の高さを付けると文字が下に寄るので、文字の大きさ・太さ・数字の幅だけを使う。
  const { fontSize = 0, fontWeight, fontVariant, lineHeight = 0 }: TextStyle = theme.typography[variant];
  const limit = maxScale ?? theme.maxFontScale[variant];
  const scale = limit === 0 ? fontScale : Math.min(fontScale, limit);
  // 欄の大きさは値によらず決める。打つたびに欄の幅が変わって並びが動かないようにする。
  const width = Math.ceil(fontSize * DIGIT_WIDTH * digits * scale);
  const height = Math.max(theme.size.touch, Math.ceil(lineHeight * scale));
  return (
    <View
      pointerEvents={editable ? 'auto' : 'none'}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: theme.space.xs, paddingHorizontal: theme.space.xs,
        borderRadius: theme.radius.md, borderWidth: theme.borderWidth.regular,
        borderColor: !editable ? 'transparent' : error ? theme.colors.danger : focused ? theme.colors.accent : theme.colors.border,
        backgroundColor: editable ? theme.colors.background : 'transparent',
      }}
    >
      {/* 読むだけのときは、数字と同じ枠の要素が名前と値（単位付き）を読み上げる。 */}
      <View
        accessible={!editable}
        accessibilityRole={editable ? undefined : 'text'}
        accessibilityLanguage="ja-JP"
        accessibilityLabel={editable ? undefined : label}
        accessibilityValue={editable ? undefined : { text: unset ? '未設定' : unit ? `${value} ${unit}` : value }}
      >
        <TextInput
          ref={input}
          value={unset ? '-' : value}
          onChangeText={onChangeText}
          editable={editable}
          inputMode={inputMode}
          accessibilityLanguage="ja-JP"
          accessibilityLabel={label}
          accessibilityHint={error ? `エラー。${error.spoken}` : undefined}
          allowFontScaling
          maxFontSizeMultiplier={limit}
          selectionColor={theme.colors.accent}
          keyboardAppearance={theme.scheme}
          onFocus={() => { setFocused(true); input.current?.setSelection(value.length, value.length); }}
          onBlur={() => setFocused(false)}
          style={{
            fontSize, fontWeight, fontVariant, width, height, padding: theme.space.none,
            textAlign: 'center', color: unset ? theme.colors.textMuted : theme.colors.text,
          }}
        />
      </View>
      {/* 未入力の「-」でも単位の場所は残し、欄の幅を変えない。 */}
      {unit && <AppText variant="caption" tone="textMuted" maxScale={maxScale} accessibilityElementsHidden style={{ opacity: unset ? 0 : 1 }}>{unit}</AppText>}
    </View>
  );
}
