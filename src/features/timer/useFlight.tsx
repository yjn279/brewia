import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { Animated, AppState, type HostInstance } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useReduceMotion } from '@/components/Fade';
import { haptic } from '@/components/haptic';
import { tasteCell } from '@/components/taste';
import { Goal } from '@/components/TasteMap';
import type { Taste } from '@/domain/types';
import { useTheme } from '@/theme';
import { flightTaste, type FinishedState, type TimerState } from './model';

type ViewRef = RefObject<HostInstance | null>;

// 丸の中心と直径（pt）。位置は、タイマーのタブ（screen）の左上から。
type Spot = { x: number; y: number; size: number };

// page は「確定」を押したときの味わいの画面、from はその図の自分の粒（未記録なら null）。
// step は、画面が薄れて消えるあいだ（leaving）、用意が現れて粒が飛んでいるあいだ（flying）、そのあと（landed）。
type Flight = { step: 'leaving' | 'flying' | 'landed'; page: FinishedState; from: Spot | null };

// 味わいの画面の「確定」から次の一杯の用意へ移る動き。画面の中身が薄れて消えてから用意が薄く現れ、選んだ自分の粒だけは消えずに、使う豆の面の前回の味わいの印へ飛ぶ。
// タイマーの状態（actual）は「確定」の時点で用意に進んでいて、ここで遅らせるのは見せ方だけ。飛んでいる途中で画面を押すか、豆を替えるか、別のタブへ移るか、アプリが裏に回ると、すぐに着いた姿にする。
// 粒が飛ぶのは、自分の味わいがあり、いまの用意がその一杯を前回とするときだけ。「視差効果を減らす」では、動かさずに切り替える。
// screen はタイマーのタブ、bead は味わいの画面の図の自分の粒、mark は使う豆の面の印の中の自分の粒。
export function useFlight(actual: TimerState, { screen, bead, mark }: { screen: ViewRef; bead: ViewRef; mark: ViewRef }) {
  const { motion } = useTheme();
  const still = useReduceMotion();
  const [flight, setFlight] = useState<Flight | null>(null);
  const step = useCallback((next: Flight['step']) => setFlight((current) => current && { ...current, step: next }), []);
  const land = useCallback(() => step('landed'), [step]);
  const takeOff = (page: FinishedState) => setFlight({ step: still ? 'landed' : 'leaving', page, from: bead.current && spotOf(bead, screen) });

  const leaving = flight?.step === 'leaving' && actual.status === 'ready';
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => step('flying'), motion.fade);
    return () => clearTimeout(timer);
  }, [leaving, motion, step]);
  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', land);
    return () => {
      subscription.remove();
      land();
    };
  }, [land]));

  const taste = flight && flight.step !== 'landed' && flight.from ? flightTaste(actual, flight.page) : null;
  // 粒を飛ばさないと決まれば、すぐに着いた扱いにする。あとで豆を選び直しても、同じ一杯の粒は二度と飛ばない。
  if (flight?.step === 'flying' && taste === null) setFlight({ ...flight, step: 'landed' });
  const flying = taste !== null && flight?.step === 'flying';
  return {
    // state は、いま見せる状態。leaving のあいだは、終了後の状態のまま。
    state: leaving ? flight.page : actual,
    leaving, flying,
    // tasted は、味わいの「確定」を終えた抽出の番号。その味わいの画面は、すべらずに消える。
    tasted: flight?.page.brew.id ?? null,
    takeOff, land,
    flyingBead: taste && flight?.from && <FlyingBead from={flight.from} taste={taste} flying={flying} mark={mark} screen={screen} onLanded={land} />,
  };
}

// 粒のいまの位置と大きさ。atTop は、本文を上端まで送ったときの位置にする。
function spotOf({ current: view }: ViewRef, { current: screen }: ViewRef, atTop = false): Spot {
  if (!view || !screen) throw new Error('粒の位置を測れません。');
  const origin = screen.getBoundingClientRect();
  const { x, y, width, height } = view.getBoundingClientRect();
  let sent = 0;
  if (atTop) for (let above = view.parentElement; above && above !== screen; above = above.parentElement) sent += above.scrollTop;
  return { x: x + width / 2 - origin.x, y: y + height / 2 - origin.y + sent, size: width };
}

// 飛ぶ粒。画面のいちばん上に重ね、from の位置と大きさで待ち、flying になると、そのとき測った mark の位置へばねで飛ぶ。
// 用意に替わった直後は、本文を上端へ送り終えていないことがあるので、着地の位置は送り終えたときの位置にする。
function FlyingBead({ from, taste, flying, mark, screen, onLanded }: { from: Spot; taste: Taste; flying: boolean; mark: ViewRef; screen: ViewRef; onLanded: () => void }) {
  const { motion, tasteColors, tasteMap } = useTheme();
  const { row, column } = tasteCell(taste);
  // progress は 0 から 1 へ進み、x・y・scale は着地までの差。
  const [{ progress, x, y, scale, transform }] = useState(() => {
    const [progress, x, y, scale] = [0, 1, 2, 3].map(() => new Animated.Value(0));
    const part = (whole: Animated.Value) => Animated.multiply(progress, whole);
    return { progress, x, y, scale, transform: [{ translateX: part(x) }, { translateY: part(y) }, { scale: Animated.add(1, part(scale)) }] };
  });
  useLayoutEffect(() => {
    if (!flying) return;
    const to = spotOf(mark, screen, true);
    x.setValue(to.x - from.x);
    y.setValue(to.y - from.y);
    scale.setValue(to.size / from.size - 1);
    const animation = Animated.spring(progress, { toValue: 1, ...motion.flight, useNativeDriver: true });
    animation.start(({ finished }) => {
      if (!finished) return;
      haptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      onLanded();
    });
    return () => animation.stop();
  }, [flying, from, mark, screen, motion, onLanded, progress, x, y, scale]);
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden style={{
      position: 'absolute', left: from.x - from.size / 2, top: from.y - from.size / 2, width: from.size, height: from.size, borderRadius: from.size / 2,
      alignItems: 'center', justifyContent: 'center', backgroundColor: tasteColors[row][column], transform,
    }}>
      {row === 1 && column === 1 && <Goal size={tasteMap.goal} />}
    </Animated.View>
  );
}
