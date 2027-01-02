import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View, type HostInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { dialSpecs, dialText, parseDirect, directDecimals, sanitizeDirect, spokenDial, unsetText, type DialKind } from '@/logic/dial';
import { useTheme, type TextTone } from '../theme';
import { AppText } from './AppText';
import { CellSurface, SurfacePressable } from './Cell';
import { deltaText, spokenDelta, type Delta } from './conditions';
import { Fade } from './Fade';
import { haptic } from './haptic';
import { useScreenDial, useScreenFocus } from './Screen';

type NumberCellProps = {
  // kind は数字の種類で、ダイヤルの範囲と刻みを決める。label は読み上げの名前。
  kind: DialKind;
  label: string;
  // name は数字の上に出す名前、unit は数字の右に小さく出す単位。
  name?: string;
  unit?: string;
  // 未入力は null で、「-」と出す（提案の差があれば、「-」を出さずに差だけを出す）。start は、未入力の数字のダイヤルが目盛りを置く始まりの値。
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
  // delta は、数字の後ろに差を出す提案の動き。
  delta?: Delta;
};

// 1 つの数字の面。押すと選ばれて茶色の面になり、画面の下にダイヤルが出る。もう一度押すと閉じる。
// 直接打てる数字（dialSpecs の direct）は、もう一度押すとその場で数字のキーボードの入力欄になり、ダイヤルを隠す。欄にはいまの数字が入り、末尾から直せる。
// 選ぶか打っている間は、下の帯の「消す」で未入力に戻せる（required を除く）。総抽出時間の大きな数字は、入りきらなければ縮める。
// 未入力の数字は、選んでも値が入らず、打つ欄は空で始まる。
// 打つたびに、範囲の中の数字はそのまま値になり、空なら未入力、範囲の外や数字でない間は打つ前の値になる。commitOnClose なら、打っている間は値を変えず、キーボードを閉じたときに同じ決まりで値にする。打たずに閉じると値は変わらない。
// キーボードを閉じると、入力は終わる。
export function NumberCell({
  kind, label, name, unit, value, start, onChange, disabled = false, required = false, error, hint, variant = 'figure', muted = false, commitOnClose = false, delta,
}: NumberCellProps) {
  const theme = useTheme();
  const id = useId();
  const cell = useRef<HostInstance>(null);
  const dial = useScreenDial();
  const reportFocus = useScreenFocus();
  const selected = dial.selected === id && onChange !== undefined && !disabled;
  const spec = dialSpecs[kind];
  // 打っている文字 text と、打つ前の値 from。
  const [typed, setTyped] = useState<{ text: string; from: number | null } | null>(null);
  // 打った最新の文字で、打っていなければ null。閉じた知らせは描き直しの前に来ることがあり、そのとき typed は 1 文字前のまま。
  const latest = useRef<string | null>(null);
  const typing = typed !== null && onChange !== undefined && !disabled;
  const active = selected || typing;
  const unset = unsetText(kind);
  useLayoutEffect(() => {
    // 打ち終える前に別の数字が選ばれたら、その数字に譲る。
    if (!selected && !(typing && dial.selected === null)) return;
    const clear = () => {
      if (typing) {
        latest.current = '';
        setTyped({ text: '', from: null });
      }
      onChange(null);
    };
    dial.show({ id, kind, label, value, start, onChange, clear: required ? undefined : { label: `${label}を${unset}に戻す`, empty: value === null && !(typing && typed.text !== ''), onPress: clear } });
  });
  useLayoutEffect(() => {
    const view = cell.current;
    if (!active || !view) return;
    reportFocus(true, view, id);
    return () => reportFocus(false, view);
  }, [active, reportFocus, id]);
  useLayoutEffect(() => {
    if (!active) return;
    return () => dial.leave(id);
  }, [active, dial, id]);

  const press = () => {
    if (selected && spec.direct !== null) {
      dial.leave(id);
      latest.current = null;
      setTyped({ text: value === null ? '' : dialText(spec, value), from: value });
      return;
    }
    if (selected) { dial.leave(id); return; }
    Keyboard.dismiss();
    dial.select(id);
    haptic(Haptics.selectionAsync());
  };
  const finishTyping = () => {
    const text = latest.current;
    if (commitOnClose && text !== null) {
      const next = text === '' ? null : parseDirect(spec, text) ?? value;
      if (next !== value) onChange?.(next);
    }
    setTyped(null);
  };
  const tone: TextTone = active ? (error ? 'onDanger' : 'onPrimary') : error ? 'danger' : muted ? 'textMuted' : 'text';
  const mutedTone: TextTone = !active ? 'textMuted' : error ? 'onDanger' : 'selectedMuted';
  const total = variant === 'total';
  const inTable = variant === 'number';
  // 反映できる変更は強調色、条件に入れられない変更は名前と同じ色。
  const pending = delta?.look === 'pending';
  const deltaTone: TextTone = active ? (pending ? 'onPrimary' : 'selectedMuted') : pending ? 'accent' : 'textMuted';
  const suggested = delta !== undefined;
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
        // 総抽出時間は、名前の上だけを空ける。数字の行の下の空きで、見える上下の余白が釣り合う。
        style={{
          flexGrow: 1, justifyContent: 'center',
          paddingTop: total ? theme.space.md : inTable ? theme.space.xs : theme.space.inset,
          paddingBottom: total ? theme.space.none : inTable ? theme.space.xs : theme.space.inset,
          alignItems: total ? 'center' : 'flex-start',
          minHeight: inTable ? (name === undefined ? theme.size.touch : theme.size.field) : total ? undefined : theme.size.condition,
          paddingHorizontal: inTable ? theme.size.pourInset : theme.space.face,
          // 差がある欄は右の余白を詰める。数字の位置は動かない。
          ...(suggested && { paddingRight: theme.space.md }),
        }}
      >
        {name !== undefined && <AppText variant="field" tone={mutedTone}>{name}</AppText>}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space.xs }}>
          {typed !== null && typing ? (
            // 入力欄の幅は、見えない同じ文字で決める。欄の幅が打つ速さに遅れると、先頭の字が隠れる。
            <View style={{ minWidth: theme.space.lg }}>
              <AppText variant="figure" numberOfLines={1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: theme.opacity.hidden, paddingRight: theme.space.xs }}>
                {typed.text || ' '}
              </AppText>
              <TextInput
                autoFocus
                value={typed.text}
                onChangeText={(raw) => {
                  const text = sanitizeDirect(spec, raw);
                  latest.current = text;
                  setTyped({ text, from: typed.from });
                  // 描き直しの前に次の文字の知らせが来ると value は古いので、比べずに毎回知らせる。
                  if (!commitOnClose) onChange(text === '' ? null : parseDirect(spec, text) ?? typed.from);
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
                style={[theme.typography.figure, StyleSheet.absoluteFill, { color: theme.colors[tone], padding: 0 }]}
              />
            </View>
          ) : (
            <AppText variant={total ? 'amount' : variant} tone={tone} numberOfLines={1} adjustsFontSizeToFit={total} style={suggested && { flexShrink: 0 }}>
              {/* 提案があるときの未入力は、幅のない文字で行の高さだけを保つ。 */}
              {value === null ? (suggested ? '\u200B' : '-') : dialText(spec, value)}
            </AppText>
          )}
          {/* 差と並べて入りきらないときは、単位だけを縮める。 */}
          {unit !== undefined && value !== null && (
            <AppText variant="field" tone={mutedTone} numberOfLines={1} adjustsFontSizeToFit={suggested} style={{ flexShrink: suggested ? 1 : 0 }}>{unit}</AppText>
          )}
          {suggested && (
            <Fade appears style={value === null && { marginLeft: -theme.space.xs }}>
              <AppText variant="overline" tone={deltaTone} numberOfLines={1} maxScale={theme.maxFontScale.figure}>{deltaText(delta, unit ?? '')}</AppText>
            </Fade>
          )}
        </View>
      </SurfacePressable>
      {/* 面の中の差は、面の読み上げにまとまって出ないので、提案の読み上げは面の外の要素にする。 */}
      {suggested && (
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`${label}の提案`} accessibilityValue={{ text: spokenDelta(delta, unit ?? '') }}
          pointerEvents="none" style={{ position: 'absolute', top: theme.space.sm, right: theme.space.face, width: theme.size.iconMark, height: theme.size.iconMark }} />
      )}
    </View>
  );
}
