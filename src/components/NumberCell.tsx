import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, TextInput, View, useWindowDimensions, type HostInstance, type TextInputInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { dialSpecs, dialText, parseDirect, directDecimals, sanitizeDirect, spokenDial, type DialKind } from '@/logic/dial';
import { useTheme, type TextTone } from '../theme';
import { AppText, useTextScale } from './AppText';
import { CellSurface, SurfacePressable } from './Cell';
import { spokenDelta, type Delta } from './conditions';
import { Fade, useProgress } from './Fade';
import { haptic } from './haptic';
import { Icon } from './Icon';
import { useScreenDial, useScreenFocus } from './Screen';

// キーボードを閉じたあと、ダイヤルに戻すまでの待ち。
const RETURN_DELAY_MS = 100;

type NumberCellProps = {
  // kind は数字の種類で、ダイヤルの範囲と刻みを決める。label は読み上げの名前。
  kind: DialKind;
  label: string;
  // name は数字の上に出す名前、unit は数字の右（condition では名前の側）に小さく出す単位。
  name?: string;
  unit?: string;
  // 未入力は null で、「-」と出す。start は、未入力の数字を選んだときに入れる始まりの値。
  value: number | null;
  start: number;
  // onChange がなければ読むだけの数字になり、面が消える。数字の位置は変わらない。disabled は、保存中などに面を残したまま押せなくする。
  onChange?: (value: number | null) => void;
  disabled?: boolean;
  // required は未入力に戻せない数字。
  required?: boolean;
  // error は誤りの理由。数字か、選んでいれば面を危険色にし、理由は読み上げで告げる。
  error?: string;
  hint?: string;
  // condition は条件の数字で、横に並ぶ狭い面に、名前・単位・数字を 3 行に積む。number は投目の表の数字で、隣の列に掛かっても縮めない。clock は総抽出時間の、時計と同じ大きさの数字。
  variant?: 'figure' | 'condition' | 'number' | 'clock';
  // tone は、選んでいない数字の色。強調色は単位にも付く。
  tone?: 'text' | 'textMuted' | 'accent';
  // delta は提案の動きで、condition の単位の行の右端に、単位の代わりに出す。
  delta?: Delta;
};

// 提案の矢印と数字。反映できる変更は強調色、条件に入れられない変更は名前と同じ色で出す。
function DeltaMark({ delta, label, unit, selected }: { delta: Delta; label: string; unit: string; selected: boolean }) {
  const theme = useTheme();
  const scale = useTextScale('overline');
  const pending = delta.look === 'pending';
  const tone: TextTone = selected ? (pending ? 'onPrimary' : 'selectedMuted') : pending ? 'accent' : 'textMuted';
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`${label}の提案`} accessibilityValue={{ text: spokenDelta(delta, unit) }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.hair }}>
      <Icon name={delta.direction} tone={tone} size="mark" scale={scale} />
      <AppText variant="overline" tone={tone}>{delta.amount}</AppText>
    </View>
  );
}

// 1 つの数字の面。押すと選ばれて茶色の面になり、画面の下にダイヤルが出る。もう一度押すと閉じる。
// 選んでいる間は、右端（condition では名前の行の右端）の印で未入力に戻せる。直接打てる数字（dialSpecs の direct）は、もう一度押すとその場で数字のキーボードの入力欄になり、ダイヤルを隠す。
// キーボードを閉じると、打った値が範囲の中なら確定し、外なら元の値のまま、選んだ状態のダイヤルに戻る。
export function NumberCell({
  kind, label, name, unit, value, start, onChange, disabled = false, required = false, error, hint, variant = 'figure', tone: restingTone = 'text', delta,
}: NumberCellProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const id = useId();
  const cell = useRef<HostInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const dial = useScreenDial();
  const reportFocus = useScreenFocus();
  const selected = dial.selected === id && value !== null && onChange !== undefined && !disabled;
  const spec = dialSpecs[kind];
  const [typed, setTyped] = useState<string | null>(null);
  const returning = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(returning.current), []);
  const typing = typed !== null && value !== null && onChange !== undefined && !disabled;
  const active = selected || typing;
  useLayoutEffect(() => { if (selected) dial.show({ id, kind, label, value, onChange }); });
  useLayoutEffect(() => {
    const view = cell.current;
    if (!active || !view) return;
    reportFocus(true, view);
    return () => {
      reportFocus(false, view);
      dial.leave(id);
    };
  }, [active, reportFocus, dial, id]);

  const press = () => {
    if (selected && spec.direct !== null && value !== null) {
      dial.leave(id);
      setTyped('');
      return;
    }
    if (selected) { dial.leave(id); return; }
    Keyboard.dismiss();
    if (value === null) onChange?.(start);
    dial.select(id);
    haptic(Haptics.selectionAsync());
  };
  const finishTyping = () => {
    const next = typed === null ? null : parseDirect(spec, typed);
    setTyped(null);
    if (next !== null && next !== value) onChange?.(next);
    // 欄の外を押した指の離した知らせが、Screen の選択を外す。それより後にダイヤルへ戻す。
    returning.current = setTimeout(() => dial.select(id), RETURN_DELAY_MS);
  };
  const tone: TextTone = active ? (error ? 'onDanger' : 'onPrimary') : error ? 'danger' : restingTone;
  const mutedTone: TextTone = !active ? 'textMuted' : error ? 'onDanger' : 'selectedMuted';
  const clock = variant === 'clock';
  const inTable = variant === 'number';
  const condition = variant === 'condition';
  // 大きな文字では、条件の面は横に並ばずに 1 列に積まれ、名前と単位を 1 行にする。
  const narrow = condition && fontScale < theme.layout.stackFontScale;
  const captionScale = useTextScale('caption');
  const figureScale = useTextScale('figure');
  const unitShown = useProgress(delta === undefined);
  const unset = kind === 'duration' ? '未計測' : '未設定';
  return (
    <View ref={cell} style={{ flexGrow: 1 }} onTouchEnd={onChange && dial.keep}>
      <CellSurface shown={onChange !== undefined} tone={!active ? 'surface' : error ? 'danger' : 'primary'} />
      <SurfacePressable
        look={active || !onChange ? 'none' : 'cell'}
        accessibilityRole={onChange ? 'button' : 'text'}
        accessibilityLanguage="ja-JP"
        accessibilityLabel={label}
        accessibilityValue={{ text: value === null ? unset : spokenDial(spec, value) }}
        accessible={!typing}
        accessibilityHint={error ? `エラー。${error}` : [hint, selected && spec.direct !== null && 'もう一度押すと数字を打てます'].filter(Boolean).join('。') || undefined}
        accessibilityState={onChange && { selected, disabled }}
        disabled={onChange && disabled}
        onPress={onChange && press}
        // iOS では文字の 1 行ごとの高さが 1 画素ずつ切り上がる。narrow の 3 行は、下の余白を足さずに、標準の文字で minHeight に収める。
        style={{
          flexGrow: 1, justifyContent: narrow ? 'flex-start' : 'center',
          paddingTop: clock ? theme.space.none : narrow ? theme.space.xs : theme.space.sm, paddingBottom: clock || narrow ? theme.space.none : theme.space.sm,
          alignItems: clock ? 'center' : 'flex-start',
          minHeight: inTable ? (name === undefined ? theme.size.touch : theme.size.field) : clock ? theme.size.clock : theme.size.condition,
          paddingLeft: clock ? theme.size.clockInset : inTable ? theme.size.pourInset : narrow ? theme.space.sm : theme.space.lg,
          paddingRight: clock ? theme.size.clockInset : inTable ? theme.size.pourInset : narrow ? theme.space.sm : theme.space.lg,
        }}
      >
        {name !== undefined && (
          <View style={{ flexDirection: narrow ? 'column' : 'row', columnGap: theme.space.xs }}>
            <AppText variant="caption" tone={mutedTone}>{name}</AppText>
            {condition && <Animated.View style={{ opacity: unitShown }}><AppText variant="caption" tone={mutedTone} numberOfLines={1} adjustsFontSizeToFit>{unit}</AppText></Animated.View>}
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', alignSelf: typing ? 'stretch' : undefined, gap: theme.space.xs }}>
          {typed !== null && typing ? (
            <TextInput
              autoFocus
              ref={input}
              placeholder={dialText(spec, value)}
              placeholderTextColor={theme.colors[mutedTone]}
              value={typed}
              onChangeText={(text) => setTyped(sanitizeDirect(spec, text))}
              onBlur={finishTyping}
              inputMode={spec.direct !== null && directDecimals(spec.direct) > 0 ? 'decimal' : 'numeric'}
              maxLength={7}
              accessibilityLanguage="ja-JP"
              accessibilityLabel={label}
              allowFontScaling
              maxFontSizeMultiplier={theme.maxFontScale.figure}
              selectionColor={theme.colors[tone]}
              keyboardAppearance={theme.scheme}
              style={[theme.typography.figure, { color: theme.colors[tone], flex: 1, height: theme.typography.figure.lineHeight * figureScale, padding: 0 }]}
            />
          ) : (
            <AppText variant={condition ? 'figure' : variant} tone={tone} numberOfLines={1} adjustsFontSizeToFit={!inTable} style={inTable && { flexShrink: 0 }}>
              {value === null ? '-' : dialText(spec, value)}
            </AppText>
          )}
          {unit !== undefined && !condition && value !== null && <AppText variant="caption" tone={restingTone === 'accent' ? 'accent' : mutedTone} style={inTable && { flexShrink: 0 }}>{unit}</AppText>}
        </View>
      </SurfacePressable>
      <View pointerEvents="none" style={{
        position: 'absolute', top: narrow ? theme.space.xs + theme.typography.caption.lineHeight * captionScale : theme.space.sm, right: narrow ? theme.space.sm : theme.space.lg,
      }}>
        <Fade>{delta !== undefined && <DeltaMark delta={delta} label={label} unit={unit ?? ''} selected={selected} />}</Fade>
      </View>
      {selected && !required && (
        <Pressable
          accessibilityRole="button"
          accessibilityLanguage="ja-JP"
          accessibilityLabel={`${label}を${unset}に戻す`}
          onPress={() => { dial.leave(id); onChange(null); }}
          style={({ pressed }) => ({
            position: 'absolute', right: 0, width: theme.size.touch,
            ...(narrow
              ? { top: 0, height: theme.size.conditionClear, alignItems: 'flex-end', paddingTop: theme.space.xs, paddingRight: theme.space.md }
              : { bottom: 0, height: inTable ? theme.size.touch : clock ? theme.size.clock : theme.size.button, alignItems: 'center', justifyContent: 'center' }),
            opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
          })}
        >
          <Icon name="clear" tone={mutedTone} size="small" />
        </Pressable>
      )}
    </View>
  );
}
