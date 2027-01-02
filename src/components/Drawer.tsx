import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useTheme } from '../theme';
import { concealed, useReduceMotion } from './Fade';
import { BackSwipe, BehindContext, type Drag } from './Screen';
import { coverTips } from './tips';
import { useTapOnly } from './useTapOnly';

// 左から出る引き出しの開閉と位置。open は開いていること、show は開閉（キーボードも閉じる）、drag は横のスワイプの指の動き。
// 指を離すと、open の位置へ収まる。「視差効果を減らす」では滑らせず、押して開閉するときは薄れて出入りする。
export function useDrawer() {
  const { motion, size } = useTheme();
  const { width } = useWindowDimensions();
  const panelWidth = width - size.drawerPeek;
  const still = useReduceMotion();
  const [open, setOpen] = useState(false);
  // 指を離した回数。開閉が変わらないときも、指の位置から収め直す。
  const [drops, setDrops] = useState(0);
  // shift は位置（0 が閉じ、1 が開き）、fade は引き出しと暗さの濃さ。
  const [shift] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(0));
  // 指が離れた直後で、指の位置から収めるところ。
  const released = useRef(false);
  // いまの shift の値と、指で引き始めたときの値。開け閉めの動きの途中で引いても、いまの位置から動く。
  const position = useRef(0);
  const grabbed = useRef<number>(null);
  useEffect(() => {
    const listener = shift.addListener(({ value }) => { position.current = value; });
    return () => shift.removeListener(listener);
  }, [shift]);
  useEffect(() => {
    const fromFinger = released.current;
    released.current = false;
    const target = open ? 1 : 0;
    if (!still) {
      fade.setValue(1);
      const slide = Animated.spring(shift, { toValue: target, ...motion.spring, overshootClamping: true, useNativeDriver: true });
      slide.start();
      return () => slide.stop();
    }
    if (fromFinger) {
      shift.setValue(target);
      fade.setValue(target);
      return;
    }
    // 位置は、現れるときは先に、消えるときは消えきってから移す。
    if (open) shift.setValue(1);
    const appear = Animated.timing(fade, { toValue: target, duration: motion.fade, useNativeDriver: true });
    appear.start(({ finished }) => { if (finished && !open) shift.setValue(0); });
    return () => appear.stop();
  }, [open, drops, still, shift, fade, motion]);
  const show = useCallback((next: boolean) => {
    Keyboard.dismiss();
    setOpen(next);
  }, []);
  const drag = useCallback<Drag>((moved) => {
    if (moved === null) {
      released.current = true;
      grabbed.current = null;
      setDrops((count) => count + 1);
      return;
    }
    grabbed.current ??= position.current;
    const at = Math.min(1, Math.max(0, grabbed.current + moved / panelWidth));
    if (open && at < 1) Keyboard.dismiss();
    fade.setValue(1);
    shift.setValue(at);
  }, [open, panelWidth, shift, fade]);
  return { open, show, drag, shift, fade, panelWidth };
}

type DrawerProps = { drawer: ReturnType<typeof useDrawer>; panel: ReactNode; children: ReactNode };

// 左から出る引き出し。children の画面の上に panel を重ねる。開くと画面は引き出しの幅だけ右へ寄り、左の端が暗くなって残る。
// 残った所を押す（縦や右へはっきり動いた指は数えない）か左へスワイプする（指に付く）か、読み上げの戻る操作で閉じる。開いている間は、children を読み上げず、children の吹き出しを出さない。
export function Drawer({ drawer: { open, show, drag, shift, fade, panelWidth }, panel, children }: DrawerProps) {
  const { colors, radius, shadows, size } = useTheme();
  const close = () => show(false);
  const tapOnly = useTapOnly();
  const focused = useIsFocused();
  // 覆いは画面をまたいで 1 つなので、この画面が前にある間だけにする。
  useLayoutEffect(() => (open && focused ? coverTips(1) : undefined), [open, focused]);
  const across = (from: number, to: number) => ({ transform: [{ translateX: shift.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }] });
  const corners = { borderTopRightRadius: radius.drawer, borderBottomRightRadius: radius.drawer };
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={[{ flex: 1 }, across(0, panelWidth)]} {...concealed(open)}>
        <BehindContext value={open}>{children}</BehindContext>
        {/* 引き出しの角の外側も暗くするので、角の丸みの分だけ左へ広げる。 */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { left: -radius.drawer, backgroundColor: colors.shade, opacity: Animated.multiply(shift, fade) }]} />
      </Animated.View>
      {/* collapsable を切るのは、この View が省かれると、読み上げの戻る操作を受け取れないため。 */}
      <View collapsable={false} style={StyleSheet.absoluteFill} {...concealed(!open)} onAccessibilityEscape={close}>
        <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: panelWidth, opacity: fade }, across(-panelWidth, 0)]}>
          {/* 影は、閉じているときに画面の左の端へはみ出さないように、開くにつれて濃くする。 */}
          <Animated.View style={[StyleSheet.absoluteFill, corners, { backgroundColor: colors.background, boxShadow: shadows.drawer, opacity: shift }]} />
          <View style={[corners, { flex: 1, overflow: 'hidden' }]}><BehindContext value={!open}>{panel}</BehindContext></View>
        </Animated.View>
        <BackSwipe enabled={false} forward onLeft={close} onDrag={({ nativeEvent: { moved } }) => drag(moved)} onDrop={() => drag(null)}
          style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: size.drawerPeek }}>
          <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel="閉じる" onPressIn={tapOnly.onPressIn} onPress={(event) => { if (!tapOnly.moved(event)) close(); }} />
        </BackSwipe>
      </View>
    </View>
  );
}
