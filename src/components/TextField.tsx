import { useEffect, useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { useScreenFocus } from './Screen';

type TextFieldProps = Omit<TextInputProps, 'style' | 'value' | 'defaultValue' | 'onChangeText' | 'allowFontScaling' | 'maxFontSizeMultiplier'> & {
  // label は読み上げの名前。mark がなければ欄の上に出す。
  label: string;
  // mark は欄の上に label の代わりに出す印（アイコンなど）。
  mark?: ReactNode;
  value: string;
  onChangeText: (value: string) => void;
  // unit は欄の中の右に出す単位。
  unit?: string;
  // error は入力した値の誤り。輪郭を危険色にし、読み上げで告げる。errorText が false なら欄の下に文を出さない（呼び出し元がまとめて出す）。
  error?: string;
  errorText?: boolean;
  // missing は埋める必要のある空欄。輪郭を強調色にして示す。
  missing?: boolean;
};

export function TextField({ label, mark, value, onChangeText, unit, error, errorText = true, missing = false, multiline = false, editable = true, onFocus, onBlur, accessibilityLabel = label, accessibilityHint, ...props }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const reportFocus = useScreenFocus();
  const [contentHeight, setContentHeight] = useState(0);
  // 入力中であることを Screen に伝える。入力中のまま欄が消えると onBlur は届かないので、後始末で入力の終わりを伝える。
  useEffect(() => {
    if (!focused) return;
    reportFocus(true);
    return () => reportFocus(false);
  }, [focused, reportFocus]);
  // 1 行の欄に行の高さを付けると文字が下に寄るので、文字の大きさと太さだけを使う。
  const { fontSize, fontWeight, lineHeight } = theme.typography.body;
  return (
    <View style={{ gap: theme.space.sm }}>
      {mark === undefined ? <AppText variant="overline" tone="textMuted">{label}</AppText> : mark}
      <View style={{
        flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center',
        borderRadius: theme.radius.md, borderWidth: theme.borderWidth.regular,
        borderColor: error ? theme.colors.danger : focused || missing ? theme.colors.accent : theme.colors.border,
        backgroundColor: editable ? theme.colors.surface : theme.colors.disabledSurface,
        paddingRight: unit ? theme.space.lg : theme.space.none,
      }}>
        <TextInput
          {...props}
          value={value}
          onChangeText={onChangeText}
          multiline={multiline}
          editable={editable}
          accessibilityLanguage="ja-JP"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={[accessibilityHint, missing && '未入力', error && `エラー。${error}`].filter(Boolean).join('。')}
          accessibilityState={{ disabled: !editable }}
          allowFontScaling
          maxFontSizeMultiplier={0}
          placeholderTextColor={theme.colors.textMuted}
          selectionColor={theme.colors.accent}
          keyboardAppearance={theme.scheme}
          scrollEnabled={!multiline}
          onContentSizeChange={(event) => {
            setContentHeight(event.nativeEvent.contentSize.height);
            props.onContentSizeChange?.(event);
          }}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={{
            flex: 1,
            fontSize, fontWeight, lineHeight: multiline ? lineHeight : undefined,
            minHeight: multiline ? Math.max(theme.size.multiline, contentHeight) : theme.size.control,
            paddingHorizontal: theme.space.lg,
            paddingVertical: theme.space.sm,
            color: editable ? theme.colors.text : theme.colors.disabledText,
            textAlignVertical: multiline ? 'top' : 'center',
          }}
        />
        {unit && <AppText tone="textMuted" accessibilityElementsHidden>{unit}</AppText>}
      </View>
      {error && errorText && <AppText variant="caption" tone="danger" accessibilityRole="alert">{error}</AppText>}
    </View>
  );
}
