import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View, type HostInstance, type TextInputInstance, type TextStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { dialSpecs, dialText, parseDirect, directDecimals, sanitizeDirect, spokenDial, unsetText, type DialKind } from '@/logic/dial';
import { useTheme, type TextTone } from '../theme';
import { AppText, useTextScale } from './AppText';
import { CellSurface, SurfacePressable } from './Cell';
import { spokenDelta, type Delta } from './conditions';
import { Fade } from './Fade';
import { haptic } from './haptic';
import { Icon } from './Icon';
import { useScreenDial, useScreenFocus } from './Screen';

// キーボードを閉じたあと、ダイヤルに戻すまでの待ち。
const RETURN_DELAY_MS = 100;

type NumberCellProps = {
  // kind は数字の種類で、ダイヤルの範囲と刻みを決める。label は読み上げの名前。
  kind: DialKind;
  label: string;
  // name は数字の上に出す名前、unit は数字の右に小さく出す単位。
  name?: string;
  unit?: string;
  // 未入力は null で、「-」と出す。start は、未入力の数字のダイヤルが目盛りを置く始まりの値。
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
  // number は投目の表の数字。total は総抽出時間の大きな数字。
  variant?: 'figure' | 'number' | 'total';
  // muted はまだ注いでいない投目の予定の数字で、控えめな色にする。
  muted?: boolean;
  // commitOnClose は、直接打つ数字を、打つたびではなくキーボードを閉じたときに値へ入れる。
  commitOnClose?: boolean;
  // delta は、面の右上に出す提案の動き。
  delta?: Delta;
};

// 提案の矢印と数字。反映できる変更は強調色、条件に入れられない変更は名前と同じ色で出す。
function DeltaMark({ delta, label, unit, selected }: { delta: Delta; label: string; unit: string; selected: boolean }) {
  const theme = useTheme();
  const scale = useTextScale('button');
  const pending = delta.look === 'pending';
  const tone: TextTone = selected ? (pending ? 'onPrimary' : 'selectedMuted') : pending ? 'accent' : 'textMuted';
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`${label}の提案`} accessibilityValue={{ text: spokenDelta(delta, unit) }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.hair }}>
      <Icon name={delta.direction} tone={tone} size="mark" scale={scale} />
      <AppText variant="button" tone={tone}>{delta.amount}</AppText>
    </View>
  );
}

// 1 つの数字の面。押すと選ばれて茶色の面になり、画面の下にダイヤルが出る。もう一度押すと閉じる。
// 選んでいる間は、右端の「消す」で未入力に戻せる。「消す」は数字の行に下端をそろえ、右端は提案にそろえる。入りきらない数字は縮める。
// 総抽出時間は数字が中央なので、「消す」を右上に置く。直接打てる数字（dialSpecs の direct）は、もう一度押すとその場で数字のキーボードの入力欄になり、ダイヤルを隠す。
// 未入力の数字は、選んでも値が入らず、打つ欄は空で始まる。
// 打つたびに、範囲の中の数字はそのまま値になり、範囲の外や数字でない間は打つ前の値になる。commitOnClose なら、打っている間は値を変えず、キーボードを閉じたときに範囲の中の数字だけを値にする。
// キーボードを閉じると、選んだ状態のダイヤルに戻る。
export function NumberCell({
  kind, label, name, unit, value, start, onChange, disabled = false, required = false, error, hint, variant = 'figure', muted = false, commitOnClose = false, delta,
}: NumberCellProps) {
  const theme = useTheme();
  const id = useId();
  const cell = useRef<HostInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const dial = useScreenDial();
  const reportFocus = useScreenFocus();
  // 「消す」を押しているあいだ。
  const [clearing, setClearing] = useState(false);
  const selected = dial.selected === id && onChange !== undefined && !disabled;
  const spec = dialSpecs[kind];
  // 打っている文字 text と、打つ前の値 from。
  const [typed, setTyped] = useState<{ text: string; from: number | null } | null>(null);
  // 打った最新の文字。閉じた知らせは描き直しの前に来ることがあり、そのとき typed は 1 文字前のまま。
  const latest = useRef('');
  const returning = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(returning.current), []);
  const typing = typed !== null && onChange !== undefined && !disabled;
  const active = selected || typing;
  useLayoutEffect(() => { if (selected) dial.show({ id, kind, label, value, start, onChange }); });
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
    if (selected && spec.direct !== null) {
      dial.leave(id);
      latest.current = '';
      setTyped({ text: '', from: value });
      return;
    }
    if (selected) { dial.leave(id); return; }
    Keyboard.dismiss();
    dial.select(id);
    haptic(Haptics.selectionAsync());
  };
  const finishTyping = () => {
    const next = commitOnClose ? parseDirect(spec, latest.current) : null;
    if (next !== null && next !== value) onChange?.(next);
    setTyped(null);
    // 欄の外を押した指の離した知らせが、Screen の選択を外す。それより後にダイヤルへ戻す。
    returning.current = setTimeout(() => dial.select(id), RETURN_DELAY_MS);
  };
  const tone: TextTone = active ? (error ? 'onDanger' : 'onPrimary') : error ? 'danger' : muted ? 'textMuted' : 'text';
  const mutedTone: TextTone = !active ? 'textMuted' : error ? 'onDanger' : 'selectedMuted';
  const total = variant === 'total';
  const inTable = variant === 'number';
  const clearable = selected && !required && value !== null;
  // 「消す」の文字。押せる範囲は、この上に重ねる。押せる範囲に収まるよう、端末の文字の大きさでは変えない。
  const clearText = (style: TextStyle) => (
    <AppText variant="overline" tone={mutedTone} maxScale={1} style={[style, { opacity: clearing ? theme.opacity.pressed : theme.opacity.resting }]}>消す</AppText>
  );
  const unset = unsetText(kind);
  // 打っている間、空の欄にうすく出す打つ前の値。未入力なら出さない。
  const before = commitOnClose ? value : typed?.from ?? null;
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
        // 上下の余白は、描いた文字が行の高さの合計を端数だけ超えても、面が minHeight のままになる幅。条件の数字は塗りの内側への幅と同じにして、大きな文字で中身が伸びても塗りに収める。
        style={{
          flexGrow: 1, justifyContent: 'center', paddingVertical: total ? theme.space.none : inTable ? theme.space.xs : theme.space.inset,
          alignItems: total ? 'center' : 'flex-start',
          minHeight: inTable ? (name === undefined ? theme.size.touch : theme.size.field) : total ? theme.size.total : theme.size.condition,
          paddingLeft: inTable ? theme.size.pourInset : theme.space.face,
          // 投目の表の狭い欄では、「消す」を塗りの内側に収めたまま、右の余白を詰める。
          paddingRight: inTable ? (clearable ? theme.space.md : theme.size.pourInset) : theme.space.face,
        }}
      >
        {name !== undefined && <AppText variant="field" tone={mutedTone}>{name}</AppText>}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', alignSelf: clearable && !total ? 'stretch' : undefined, gap: theme.space.xs }}>
          {typed !== null && typing ? (
            <TextInput
              autoFocus
              ref={input}
              placeholder={before === null ? undefined : dialText(spec, before)}
              placeholderTextColor={theme.colors[mutedTone]}
              value={typed.text}
              onChangeText={(raw) => {
                const text = sanitizeDirect(spec, raw);
                latest.current = text;
                setTyped({ text, from: typed.from });
                // 描き直しの前に次の文字の知らせが来ると value は古いので、比べずに毎回知らせる。
                if (!commitOnClose) onChange(parseDirect(spec, text) ?? typed.from);
              }}
              onBlur={finishTyping}
              inputMode={spec.direct !== null && directDecimals(spec.direct) > 0 ? 'decimal' : 'numeric'}
              maxLength={7}
              accessibilityLanguage="ja-JP"
              accessibilityLabel={label}
              allowFontScaling
              maxFontSizeMultiplier={theme.maxFontScale.figure}
              selectionColor={theme.colors[tone]}
              keyboardAppearance={theme.scheme}
              style={[theme.typography.figure, { color: theme.colors[tone], minWidth: theme.space.lg, padding: 0 }]}
            />
          ) : (
            <AppText variant={total ? 'amount' : variant} tone={tone} numberOfLines={1} adjustsFontSizeToFit={total || clearable}>
              {value === null ? '-' : dialText(spec, value)}
            </AppText>
          )}
          {unit !== undefined && value !== null && <AppText variant="field" tone={mutedTone} style={{ flexShrink: 0 }}>{unit}</AppText>}
          {clearable && !total && clearText({ marginLeft: 'auto', flexShrink: 0 })}
        </View>
      </SurfacePressable>
      {/* 提案は、数字の上の名前の行に置く。 */}
      <Fade style={{ position: 'absolute', top: theme.space.sm, right: theme.space.face }}>
        {delta !== undefined && <DeltaMark delta={delta} label={label} unit={unit ?? ''} selected={selected} />}
      </Fade>
      {clearable && (
        <Pressable
          accessibilityRole="button"
          accessibilityLanguage="ja-JP"
          accessibilityLabel={`${label}を${unset}に戻す`}
          onPress={() => { setClearing(false); dial.leave(id); onChange(null); }}
          onPressIn={() => setClearing(true)}
          onPressOut={() => setClearing(false)}
          // 表の外の幅は、右の余白の内側に置く文字の全体が入る長さ。
          style={{
            position: 'absolute', right: 0, top: total ? 0 : undefined, bottom: total ? undefined : 0,
            width: inTable ? theme.size.touch : theme.size.touch + theme.space.xs, height: inTable ? theme.size.touch : theme.size.button, justifyContent: 'center',
          }}
        >
          {total && clearText({ position: 'absolute', right: theme.space.face })}
        </Pressable>
      )}
    </View>
  );
}
