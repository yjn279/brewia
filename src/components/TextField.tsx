import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, TextInput, View, type HostInstance, type TextInputInstance, type TextInputProps } from 'react-native';
import type { InputIssue } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { CellSurface, FieldName, FROM_PHOTO } from './Cell';
import { useScreenFocus } from './Screen';

// 打てる文字数の上限。サーバーは、1 件の記録を 64 KB までしか受け取らない。
const MAX_LENGTH = 200;
const MEMO_MAX_LENGTH = 5000;

type TextFieldProps = Pick<TextInputProps, 'inputMode' | 'returnKeyType' | 'onSubmitEditing' | 'editable' | 'onFocus' | 'onBlur' | 'accessibilityLabel' | 'accessibilityHint'> & {
  // label は面の上に出す名前。読み上げの名前を変えるときは accessibilityLabel を渡す。
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  // memo は改行を入れられる欄。
  memo?: boolean;
  // unit は値のすぐ右に出す単位。
  unit?: string;
  // large は、画面の主になる値の欄。値を数字と同じ大きさで書き、面を条件の面と同じ高さにする。
  large?: boolean;
  // required は埋める必要のある欄。値を太くし（large では変えない）、空のあいだは名前を本文の色で太く出す。
  required?: boolean;
  // error は入力した値の誤り。値を危険色にし、面の右上に短い語句を出す。全文は読み上げが告げる。
  error?: InputIssue;
  // fromPhoto は、値が写真から入ったままの欄。
  fromPhoto?: boolean;
  // action は面の右端に重ねる、押せる大きさのアイコンのボタン。
  action?: ReactNode;
  // revealRange は入力中にキーボードと下の帯の上に見せる範囲。欄のすぐ下に押すボタンがあるときに、欄とボタンを囲む範囲を渡す。省略すると欄そのもの。
  revealRange?: RefObject<HostInstance | null>;
};

// 文字を入れる面。名前の下に値を置き、空で入力中でなければ「-」を出す。長い値は折り返して全体を見せ、メモのほかは改行を入れない。
// 面のどこを押しても入力が始まり、メモのほかは値の末尾から続けて書ける。
// 末尾から書けるように、入力していない欄を押した指は、面が受け取って文字の欄を選ぶ。文字の欄に直に届くと、iOS がカーソルを押した位置に置き、末尾へ動かす指示が効かないことがある。
export function TextField({ label, value, onChangeText, memo = false, unit, large = false, required = false, error, fromPhoto = false, action, revealRange, onFocus, onBlur, accessibilityLabel = label, accessibilityHint, ...props }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const reportFocus = useScreenFocus();
  const input = useRef<TextInputInstance>(null);
  // 入力中であることを Screen に伝える。入力中のまま欄が消えると onBlur は届かないので、後始末で入力の終わりを伝える。
  useEffect(() => {
    const view = revealRange?.current ?? input.current;
    if (!focused || !view) return;
    reportFocus(true, view);
    return () => reportFocus(false, view);
  }, [focused, reportFocus, revealRange]);
  const nameScale = useTextScale('caption');
  const variant = large ? 'figure' : required ? 'label' : 'body';
  const { fontSize, fontWeight, lineHeight } = theme.typography[variant];
  const inset = theme.size.fieldInset;
  const nameHeight = theme.typography.caption.lineHeight * nameScale + theme.space.hair;
  const missing = required && value.trim() === '';
  // 右の余白。右端にボタンがあれば、その分を空ける。
  const right = action ? theme.size.touch + theme.space.xs : theme.space.lg;
  return (
    <Pressable accessible={false} disabled={props.editable === false} onPress={() => input.current?.focus()} style={{ flexGrow: 1 }}>
      <CellSurface />
      <TextInput
        {...props}
        pointerEvents={focused || memo ? 'auto' : 'none'}
        ref={input}
        value={value}
        onChangeText={memo ? onChangeText : (text) => onChangeText(text.replace(/[\r\n]+/g, ' '))}
        multiline
        maxLength={memo ? MEMO_MAX_LENGTH : MAX_LENGTH}
        submitBehavior={memo ? 'newline' : 'blurAndSubmit'}
        scrollEnabled={false}
        accessibilityLanguage="ja-JP"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={[accessibilityHint, missing && '未入力', fromPhoto && FROM_PHOTO, error && `エラー。${error.spoken}`].filter(Boolean).join('。')}
        allowFontScaling
        maxFontSizeMultiplier={theme.maxFontScale[variant]}
        selectionColor={theme.colors.text}
        keyboardAppearance={theme.scheme}
        onFocus={(event) => { setFocused(true); if (!memo) input.current?.setSelection(value.length, value.length); onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); onBlur?.(event); }}
        style={{
          flexGrow: 1, minHeight: large ? theme.size.condition : theme.size.field,
          paddingLeft: theme.space.lg + (large ? theme.typography.figure.marginLeft : 0), paddingRight: right, paddingTop: inset + nameHeight, paddingBottom: inset,
          fontSize, fontWeight, lineHeight, color: error ? theme.colors.danger : theme.colors.text, textAlignVertical: 'top',
        }}
      />
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', top: inset, left: theme.space.lg, right, flexDirection: 'row', justifyContent: 'space-between' }}>
        <FieldName label={label} missing={missing} fromPhoto={fromPhoto} />
        {error && <AppText variant="caption" tone="danger">{error.text}</AppText>}
      </View>
      {/* 値と同じ位置に、空なら「-」を、単位があれば見えない値に続けて単位を重ねる。欄の placeholder は読み上げの名前に混ざるので使わない。 */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', top: inset + nameHeight, left: theme.space.lg, flexDirection: 'row', alignItems: 'baseline', gap: theme.space.xs }}>
        {value === '' && !focused && <AppText variant={variant}>-</AppText>}
        {unit !== undefined && value !== '' && <>
          <AppText variant={variant} style={{ opacity: theme.opacity.hidden }}>{value}</AppText>
          <AppText variant="caption" tone="textMuted">{unit}</AppText>
        </>}
      </View>
      {action && <View style={{ position: 'absolute', right: theme.space.xs, top: 0, bottom: 0, justifyContent: 'center' }}>{action}</View>}
    </Pressable>
  );
}
