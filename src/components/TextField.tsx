import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { TextInput, View, type HostInstance, type TextInputProps } from 'react-native';
import type { InputIssue } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { useInFieldRow } from './FormGroup';
import { useScreenFocus } from './Screen';

type TextFieldProps = Omit<TextInputProps, 'style' | 'value' | 'defaultValue' | 'onChangeText' | 'allowFontScaling' | 'maxFontSizeMultiplier' | 'placeholder' | 'placeholderTextColor'> & {
  // label は読み上げの名前。mark がなければ欄の名前として欄の上に出す。
  label: string;
  // mark は欄の上に label の代わりに出す名前（アイコンと名前など）。null なら何も出さない（呼び出し元が名前を出す）。
  mark?: ReactNode;
  value: string;
  onChangeText: (value: string) => void;
  // unit は欄の中の右に出す単位。
  unit?: string;
  // error は入力した値の誤り。輪郭を危険色にし、欄の読み上げのヒントで全文を告げ、欄の下に短い語句を 1 行出す。errorText が false なら語句を出さない（呼び出し元が出す）。
  error?: InputIssue;
  errorText?: boolean;
  // missing は埋める必要のある空欄。輪郭を強調色にして示す。
  missing?: boolean;
  // revealRange は入力中にキーボードと下の帯の上に見せる範囲。欄のすぐ下に押すボタンがあるときに、欄とボタンを囲む範囲を渡す。省略すると欄そのもの。
  revealRange?: RefObject<HostInstance | null>;
};

export function TextField({ label, mark, value, onChangeText, unit, error, errorText = true, missing = false, revealRange, multiline = false, editable = true, onFocus, onBlur, accessibilityLabel = label, accessibilityHint, ...props }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const reportFocus = useScreenFocus();
  // 2 列の行の中では、枠を列の高さいっぱいに伸ばし、隣の欄と下端をそろえる。
  const fill = useInFieldRow();
  const [contentHeight, setContentHeight] = useState(0);
  // 入力中であることを Screen に伝える。入力中のまま欄が消えると onBlur は届かないので、後始末で入力の終わりを伝える。
  useEffect(() => {
    if (!focused) return;
    reportFocus(true, revealRange?.current);
    return () => reportFocus(false);
  }, [focused, reportFocus, revealRange]);
  // 1 行の欄に行の高さを付けると文字が下に寄るので、文字の大きさと太さだけを使う。
  const { fontSize, fontWeight, lineHeight } = theme.typography.body;
  return (
    <View style={{ gap: theme.space.sm, flexGrow: fill ? 1 : 0 }}>
      {mark === undefined ? <AppText variant="overline" tone="textMuted">{label}</AppText> : mark}
      <View style={{
        flexGrow: fill ? 1 : 0,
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
          accessibilityHint={[accessibilityHint, missing && '未入力', error && `エラー。${error.spoken}`].filter(Boolean).join('。')}
          accessibilityState={{ disabled: !editable }}
          allowFontScaling
          maxFontSizeMultiplier={0}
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
            // 伸ばした枠の中では、1 行の欄も枠の高さいっぱいに広げ、押せる範囲を枠と一致させる（文字は上下の中央に出る）。
            alignSelf: fill && !multiline ? 'stretch' : 'auto',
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
      {error && errorText && <IssueText issue={error} />}
    </View>
  );
}

// 入力の誤りの理由を、画面に短い語句で 1 行出す。全文は誤りのある欄の読み上げが告げるので、この語句は読み上げから隠す。
export function IssueText({ issue }: { issue: InputIssue }) {
  return <AppText variant="caption" tone="danger" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" numberOfLines={1}>{issue.text}</AppText>;
}
