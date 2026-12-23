import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { useReduceMotion } from './Fade';
import { Icon } from './Icon';
import { describeTaste, sameTaste, tasteCell, tasteCorners, tasteFromCell, tasteTracks, TASTE_INDICES, type TasteTracks, type TasteValue } from './taste';

type Taster = { name: string; taste: TasteValue | null };

type TasteMapProps = {
  // people は飲んだ人全員（名前の列の順）、selected はそのうち味わいを選んでいる人の番号。
  people: readonly Taster[];
  selected: number;
  onChange: (taste: TasteValue | null) => void;
  disabled?: boolean;
};

const CENTER: TasteValue = { strength: 0, bias: 0 };
const AnimatedText = Animated.createAnimatedComponent(AppText);

function haptic(feedback: Promise<void>) {
  feedback.catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
}

// target へ動く値。motion は、ばねか、一定の時間（ミリ秒）。動いている途中で target が変わると、ばねはその速さのまま新しい先へ向かう。
// from は出始めの値。still は「視差効果を減らす」の設定で、動かさずに切り替える。
// 太さと角丸はネイティブの駆動で動かせないので、同じ面に付ける透明度も含めて JS で動かす。
function useMoving(target: number, motion: { stiffness: number; damping: number; mass: number } | number, still: boolean, from = target): Animated.Value {
  const [value] = useState(() => new Animated.Value(from));
  const heading = useRef(from);
  useEffect(() => {
    if (heading.current === target) return;
    heading.current = target;
    if (still) value.setValue(target);
    else if (typeof motion === 'number') Animated.timing(value, { toValue: target, duration: motion, useNativeDriver: false }).start();
    else Animated.spring(value, { toValue: target, ...motion, useNativeDriver: false }).start();
  }, [value, target, motion, still]);
  return value;
}

function useMovingTracks([first, second, third]: TasteTracks, still: boolean) {
  const { tasteSpring } = useTheme().motion;
  return [useMoving(first, tasteSpring, still), useMoving(second, tasteSpring, still), useMoving(third, tasteSpring, still)];
}

// 軸の言葉。3 つの行か列の太さに付いて動き、選んだ行か列（chosen）の言葉だけが濃くなる。
function AxisWords({ words, tracks, chosen, still }: { words: readonly [string, string]; tracks: Animated.Value[]; chosen: number | undefined; still: boolean }) {
  const [start, end] = words;
  return (
    <>
      <Animated.View style={{ flex: tracks[0], alignItems: 'center', justifyContent: 'center' }}><AxisWord hot={chosen === 0} still={still}>{start}</AxisWord></Animated.View>
      <Animated.View style={{ flex: tracks[1] }} />
      <Animated.View style={{ flex: tracks[2], alignItems: 'center', justifyContent: 'center' }}><AxisWord hot={chosen === 2} still={still}>{end}</AxisWord></Animated.View>
    </>
  );
}

function AxisWord({ hot, still, children }: { hot: boolean; still: boolean; children: string }) {
  const theme = useTheme();
  const tone = useMoving(hot ? 1 : 0, theme.motion.tasteWord, still);
  const color = tone.interpolate({ inputRange: [0, 1], outputRange: [theme.colors.textMuted, theme.colors.text] });
  return <AnimatedText variant="overline" maxScale={theme.tasteMap.axis.scale} style={{ color, letterSpacing: 0 }}>{children}</AnimatedText>;
}

// 飲んだ人の名前の札。味わいを選んでいる人の札だけを濃くする。
function NameTag({ name, selected, still }: { name: string; selected: boolean; still: boolean }) {
  const theme = useTheme();
  const { tag } = theme.tasteMap;
  const shown = useMoving(1, theme.motion.fade, still, 0);
  return (
    <Animated.View style={{
      maxWidth: '100%', paddingHorizontal: tag.paddingHorizontal, paddingVertical: tag.paddingVertical, borderRadius: theme.radius.full,
      backgroundColor: selected ? theme.colors.primary : theme.colors.background,
      opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [tag.from, 1] }) }],
    }}>
      <AppText variant="overline" tone={selected ? 'onPrimary' : 'text'} maxScale={tag.scale} numberOfLines={1}>{name}</AppText>
    </Animated.View>
  );
}

// 1 つの面。選んだ面は丸くなり、ほかの面は四角のまま。書き換えられないときは、選んだ面のほかを薄くする。
function Tile({ row, column, people, selected, disabled, still, onTouch, onChoose }: {
  row: number; column: number; people: readonly Taster[]; selected: number; disabled: boolean; still: boolean;
  onTouch: (taste: TasteValue, touching: boolean) => void; onChoose: (taste: TasteValue) => void;
}) {
  const theme = useTheme();
  const shape = theme.tasteMap;
  const taste = tasteFromCell(row, column);
  const chosen = sameTaste(people[selected].taste, taste);
  const here = people.filter((person) => sameTaste(person.taste, taste));
  const tagged = people.length > 1 && here.length > 0;
  const round = useMoving(chosen ? 1 : 0, theme.motion.tasteSpring, still);
  const opacity = useMoving(disabled && !chosen ? theme.opacity.locked : theme.opacity.resting, theme.motion.fade, still);
  const goal = useMoving(disabled || tagged ? theme.opacity.hidden : theme.opacity.resting, theme.motion.fade, still);
  const rounding = (radius: number) => round.interpolate({ inputRange: [0, 1], outputRange: [radius, shape.circle], extrapolate: 'clamp' });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={describeTaste(taste)}
      accessibilityValue={here.length === 0 ? undefined : { text: here.map((person) => person.name).join('、') }}
      accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled}
      onPressIn={() => onTouch(taste, true)}
      onPressOut={() => onTouch(taste, false)}
      onPress={() => { if (!chosen) onChoose(taste); }}
      style={{
        flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'center',
        gap: shape.tag.gap, paddingHorizontal: chosen ? shape.tag.insetRound : shape.tag.inset,
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { opacity, backgroundColor: theme.tasteColors[row][column], ...tasteCorners(row, column, rounding(shape.corner), rounding(shape.radius)) }]} />
      {sameTaste(taste, CENTER) && (
        <Animated.View style={{
          position: 'absolute', left: '50%', top: '50%', width: shape.goal, height: shape.goal, margin: -shape.goal / 2, borderRadius: theme.radius.full,
          backgroundColor: theme.colors.tasteGoal, opacity: goal,
        }} />
      )}
      {tagged && here.map((person) => <NameTag key={person.name} name={person.name} selected={person === people[selected]} still={still} />)}
    </Pressable>
  );
}

// 味わいの 3×3 の図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味）。9 つの面を押すと selected の人の味わいが決まり、その行と列が広がって、面が丸になる。
// 飲んだ人が 2 人以上いれば、全員の名前の札をそれぞれの味わいの面に置く。選んだ味わいは呼び出し元に渡すだけで、保存は呼び出し元が行う。
// 行と列の太さは比（flex）で持つので、動いている間も図の外形は変わらない。
export function TasteMap({ people, selected, onChange, disabled = false }: TasteMapProps) {
  const theme = useTheme();
  const shape = theme.tasteMap;
  const still = useReduceMotion();
  const { fontScale } = useWindowDimensions();
  const axisWidth = shape.axis.width * Math.min(fontScale, shape.axis.scale);
  const value = people[selected].taste;
  const cell = value === null ? undefined : tasteCell(value);
  const [touched, setTouched] = useState<TasteValue | null>(null);
  const tracks = tasteTracks({ value, chosen: shape.chosen, touched, touch: shape.touch });
  const rows = useMovingTracks(tracks.rows, still);
  const columns = useMovingTracks(tracks.columns, still);
  const clearable = value !== null && !disabled;
  const clear = useMoving(clearable ? theme.opacity.resting : theme.opacity.hidden, theme.motion.fade, still);
  // 続けて別の面に触れると、前の面から離れた知らせが後に届くことがある。
  const touch = (taste: TasteValue, touching: boolean) => setTouched((current) => (touching ? taste : sameTaste(current, taste) ? null : current));
  const choose = (taste: TasteValue) => {
    haptic(sameTaste(taste, CENTER) ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    onChange(taste);
  };
  return (
    <View style={{ gap: shape.axis.gap }}>
      <View style={{ flexDirection: 'row', gap: shape.axis.gap }}>
        <View accessibilityElementsHidden style={{ width: axisWidth, gap: shape.gap }}>
          <AxisWords words={['濃い', '薄い']} tracks={rows} chosen={cell?.row} still={still} />
        </View>
        <View style={{ flex: 1, aspectRatio: 1, gap: shape.gap }}>
          {TASTE_INDICES.map((row) => (
            <Animated.View key={row} style={{ flex: rows[row], flexDirection: 'row', gap: shape.gap }}>
              {TASTE_INDICES.map((column) => (
                <Animated.View key={column} style={{ flex: columns[column] }}>
                  <Tile row={row} column={column} people={people} selected={selected} disabled={disabled} still={still} onTouch={touch} onChoose={choose} />
                </Animated.View>
              ))}
            </Animated.View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: shape.axis.gap }}>
        <View style={{ width: axisWidth, height: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View pointerEvents={clearable ? 'auto' : 'none'} accessibilityElementsHidden={!clearable} style={{ opacity: clear }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLanguage="ja-JP"
              accessibilityLabel="味わいを消す"
              onPress={() => { haptic(Haptics.selectionAsync()); onChange(null); }}
              style={({ pressed }) => ({
                width: theme.size.touch, height: theme.size.touch, alignItems: 'center', justifyContent: 'center',
                opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
              })}
            >
              <Icon name="clear" tone="tickMajor" size="clear" />
            </Pressable>
          </Animated.View>
        </View>
        <View accessibilityElementsHidden style={{ flex: 1, flexDirection: 'row', gap: shape.gap }}>
          <AxisWords words={['酸味', '苦味']} tracks={columns} chosen={cell?.column} still={still} />
        </View>
      </View>
    </View>
  );
}

// 一覧などに添える小さな印。図と同じ形を縮め、味わいの面だけに色を付ける。読み上げは置かれた場所のラベルが担う。
// tinted は提案を反映するボタンの中の印で、薄い面をそのボタンに合わせた色にする。
export function TasteMark({ value, tinted = false }: { value: TasteValue | null; tinted?: boolean }) {
  const theme = useTheme();
  const shape = theme.tasteMark;
  const { rows, columns } = tasteTracks({ value, chosen: shape.chosen });
  return (
    <View accessibilityElementsHidden style={{ width: shape.size, height: shape.size, gap: shape.gap }}>
      {TASTE_INDICES.map((row) => (
        <View key={row} style={{ flex: rows[row], flexDirection: 'row', gap: shape.gap }}>
          {TASTE_INDICES.map((column) => {
            const taste = tasteFromCell(row, column);
            const chosen = sameTaste(value, taste);
            return (
              <View key={column} style={{
                flex: columns[column], alignItems: 'center', justifyContent: 'center',
                backgroundColor: chosen ? theme.tasteColors[row][column] : tinted ? theme.colors.accentFaint : theme.colors.faint,
                ...(chosen ? { borderRadius: theme.radius.full } : tasteCorners(row, column, shape.corner, shape.radius)),
              }}>
                {chosen && sameTaste(taste, CENTER) && (
                  <View style={{ width: shape.goal, height: shape.goal, borderRadius: theme.radius.full, backgroundColor: theme.colors.tasteGoal }} />
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
