import { useEffect, useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { useScreenFocus } from './Screen';

type TextFieldProps = Omit<TextInputProps, 'style' | 'value' | 'defaultValue' | 'onChangeText' | 'allowFontScaling' | 'maxFontSizeMultiplier'> & {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  hint?: string;
};

export function TextField({ label, value, onChangeText, error, hint, multiline = false, editable = true, onFocus, onBlur, accessibilityLabel = label, accessibilityHint, ...props }: TextFieldProps) {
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
      <AppText variant="overline" tone="textMuted">{label}</AppText>
      <TextInput
        {...props}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        editable={editable}
        accessibilityLanguage="ja-JP"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={[accessibilityHint, hint, error && `エラー。${error}`].filter(Boolean).join('。')}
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
        style={[
          {
            fontSize, fontWeight, lineHeight: multiline ? lineHeight : undefined,
            minHeight: multiline ? Math.max(theme.size.multiline, contentHeight) : theme.size.control,
            paddingHorizontal: theme.space.lg,
            paddingVertical: theme.space.sm,
            borderRadius: theme.radius.md,
            borderWidth: theme.borderWidth.regular,
            borderColor: error ? theme.colors.danger : focused ? theme.colors.accent : theme.colors.border,
            color: editable ? theme.colors.text : theme.colors.disabledText,
            backgroundColor: editable ? theme.colors.surface : theme.colors.disabledSurface,
            textAlignVertical: multiline ? 'top' : 'center',
          },
        ]}
      />
      {hint && <AppText variant="caption" tone="textMuted">{hint}</AppText>}
      {error && <AppText variant="caption" tone="danger" accessibilityRole="alert">{error}</AppText>}
    </View>
  );
}
