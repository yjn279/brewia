import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import { TextInput, View, type HostInstance, type TextInputInstance, type TextInputProps, type TextStyle } from 'react-native';
import type { InputIssue } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { useInFieldRow } from './FormGroup';
import { useScreenFocus } from './Screen';

type TextFieldProps = Omit<TextInputProps, 'ref' | 'style' | 'value' | 'defaultValue' | 'onChangeText' | 'allowFontScaling' | 'maxFontSizeMultiplier' | 'placeholder' | 'placeholderTextColor'> & {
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
  // prominent は面の中でいちばん先に埋める欄。入力の文字を見出しの大きさにする。
  prominent?: boolean;
  // variant は文字の大きさ。figure は数字を figure の大きさで出す小さな欄で、欄の幅は数字に合わせ、余白を詰め、単位を小さい文字にする。
  variant?: 'body' | 'figure';
  // revealRange は入力中にキーボードと下の帯の上に見せる範囲。欄のすぐ下に押すボタンがあるときに、欄とボタンを囲む範囲を渡す。省略すると欄そのもの。
  revealRange?: RefObject<HostInstance | null>;
  // ref は欄の入力部分。外から入力中にするときに使う。
  ref?: Ref<TextInputInstance>;
};

export function TextField({ label, mark, value, onChangeText, unit, error, errorText = true, missing = false, prominent = false, variant = 'body', revealRange, ref, multiline = false, editable = true, onFocus, onBlur, accessibilityLabel = label, accessibilityHint, ...props }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const reportFocus = useScreenFocus();
  // 2 列の行の中では、枠を列の高さいっぱいに伸ばし、隣の欄と下端をそろえる。
  const fill = useInFieldRow();
  const [contentHeight, setContentHeight] = useState(0);
  const input = useRef<TextInputInstance>(null);
  // 外から渡された ref にも、同じ入力部分を渡す。
  useImperativeHandle(ref, () => input.current as TextInputInstance, []);
  // 入力中であることを Screen に伝える。入力中のまま欄が消えると onBlur は届かないので、後始末で入力の終わりを伝える。
  useEffect(() => {
    if (!focused) return;
    reportFocus(true, revealRange?.current);
    return () => reportFocus(false);
  }, [focused, reportFocus, revealRange]);
  // 2 列の行の中の 1 行の欄は、長い値を折り返して全体を見せる（改行は入れない）。
  const wrap = fill && !multiline;
  const lines = multiline || wrap;
  const figure = variant === 'figure';
  // 1 行の欄に行の高さを付けると文字が下に寄るので、文字の大きさ・太さ・数字の幅だけを使う。
  const typeName = prominent ? 'title' : variant;
  const { fontSize, fontWeight, lineHeight = 0, fontVariant }: TextStyle = theme.typography[typeName];
  return (
    <View style={{ gap: theme.space.sm, flexGrow: fill ? 1 : 0 }}>
      {mark === undefined ? <AppText variant="overline" tone="textMuted">{label}</AppText> : mark}
      <View style={{
        flexGrow: fill ? 1 : 0,
        flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center',
        borderRadius: theme.radius.md, borderWidth: theme.borderWidth.regular,
        borderColor: error ? theme.colors.danger : focused || missing ? theme.colors.accent : theme.colors.border,
        backgroundColor: editable ? theme.colors.background : theme.colors.disabledSurface,
        paddingRight: unit ? (figure ? theme.space.sm : theme.space.lg) : theme.space.none,
      }}>
        <TextInput
          {...props}
          ref={input}
          value={value}
          onChangeText={wrap ? (text) => onChangeText(text.replace(/[\r\n]+/g, ' ')) : onChangeText}
          multiline={lines}
          submitBehavior={wrap ? 'blurAndSubmit' : props.submitBehavior}
          editable={editable}
          accessibilityLanguage="ja-JP"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={[accessibilityHint, missing && '未入力', error && `エラー。${error.spoken}`].filter(Boolean).join('。')}
          accessibilityState={{ disabled: !editable }}
          allowFontScaling
          maxFontSizeMultiplier={theme.maxFontScale[typeName]}
          selectionColor={theme.colors.accent}
          keyboardAppearance={theme.scheme}
          scrollEnabled={!lines}
          onContentSizeChange={(event) => {
            setContentHeight(event.nativeEvent.contentSize.height);
            props.onContentSizeChange?.(event);
          }}
          // メモ以外の欄は、押した位置によらず、値の末尾から続けて書ける（大きな文字や折り返しで、押した位置が値の途中に当たっても）。空の欄はカーソルが末尾にあるので送らない。
          onFocus={(event) => { setFocused(true); if (!multiline && value) input.current?.setSelection(value.length, value.length); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={{
            flex: figure ? undefined : 1,
            minWidth: figure ? theme.size.touch : undefined,
            // 伸ばした枠の中では、折り返す欄も枠の高さいっぱいに広げ、押せる範囲を枠と一致させる（文字は上に寄せ、1 行なら欄の上下の中央に出る）。
            alignSelf: wrap ? 'stretch' : 'auto',
            fontSize, fontWeight, fontVariant, lineHeight: lines ? lineHeight : undefined,
            minHeight: Math.max(multiline ? theme.size.multiline : theme.size.control, lines ? contentHeight : 0),
            paddingHorizontal: figure ? theme.space.xs : theme.space.lg,
            paddingVertical: wrap ? (theme.size.control - lineHeight) / 2 : theme.space.sm,
            color: editable ? theme.colors.text : theme.colors.disabledText,
            textAlignVertical: lines ? 'top' : 'center',
          }}
        />
        {unit && <AppText variant={figure ? 'caption' : 'body'} tone="textMuted" accessibilityElementsHidden>{unit}</AppText>}
      </View>
      {error && errorText && <IssueText issue={error} />}
    </View>
  );
}

// 入力の誤りの理由を、画面に短い語句で 1 行出す。全文は誤りのある欄の読み上げが告げるので、この語句は読み上げから隠す。
export function IssueText({ issue }: { issue: InputIssue }) {
  return <AppText variant="caption" tone="danger" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" numberOfLines={1}>{issue.text}</AppText>;
}
