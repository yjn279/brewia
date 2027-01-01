import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useTheme } from '../theme';
import { concealed, useReduceMotion } from './Fade';
import { BackSwipe } from './Screen';
import { coverTips } from './tips';

type DrawerProps = { open: boolean; onClose: () => void; panel: ReactNode; children: ReactNode };

// 左から出る引き出し。children の画面の上に panel を重ねる。開くと画面は引き出しの幅だけ右へ寄り、左の端が暗くなって残る。
// 残った所を押すか左へスワイプするか、読み上げの戻る操作で onClose を呼ぶ。開いている間は、children を読み上げず、children の吹き出しを出さない。
// 「視差効果を減らす」では、滑らせずに薄れて出入りする。
export function Drawer({ open, onClose, panel, children }: DrawerProps) {
  const { colors, motion, radius, shadows, size } = useTheme();
  const { width } = useWindowDimensions();
  const panelWidth = width - size.drawerPeek;
  const still = useReduceMotion();
  // shift は位置（0 が閉じ、1 が開き）、fade は引き出しと暗さの濃さ。
  const [shift] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const target = open ? 1 : 0;
    if (!still) {
      fade.setValue(1);
      const slide = Animated.spring(shift, { toValue: target, ...motion.spring, overshootClamping: true, useNativeDriver: true });
      slide.start();
      return () => slide.stop();
    }
    // 位置は、現れるときは先に、消えるときは消えきってから移す。
    if (open) shift.setValue(1);
    const appear = Animated.timing(fade, { toValue: target, duration: motion.fade, useNativeDriver: true });
    appear.start(({ finished }) => { if (finished && !open) shift.setValue(0); });
    return () => appear.stop();
  }, [open, still, shift, fade, motion]);
  const focused = useIsFocused();
  // 覆いは画面をまたいで 1 つなので、この画面が前にある間だけにする。
  useLayoutEffect(() => (open && focused ? coverTips(1) : undefined), [open, focused]);
  const across = (from: number, to: number) => ({ transform: [{ translateX: shift.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }] });
  const corners = { borderTopRightRadius: radius.drawer, borderBottomRightRadius: radius.drawer };
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={[{ flex: 1 }, across(0, panelWidth)]} {...concealed(open)}>
        {children}
        {/* 引き出しの角の外側も暗くするので、角の丸みの分だけ左へ広げる。 */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { left: -radius.drawer, backgroundColor: colors.shade, opacity: Animated.multiply(shift, fade) }]} />
      </Animated.View>
      <View style={StyleSheet.absoluteFill} {...concealed(!open)} onAccessibilityEscape={onClose}>
        <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: panelWidth, opacity: fade }, across(-panelWidth, 0)]}>
          {/* 影は、閉じているときに画面の左の端へはみ出さないように、開くにつれて濃くする。 */}
          <Animated.View style={[StyleSheet.absoluteFill, corners, { backgroundColor: colors.background, boxShadow: shadows.drawer, opacity: shift }]} />
          <View style={[corners, { flex: 1, overflow: 'hidden' }]}>{panel}</View>
        </Animated.View>
        <BackSwipe enabled={false} forward onLeft={onClose} style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: size.drawerPeek }}>
          <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel="閉じる" onPress={onClose} />
        </BackSwipe>
      </View>
    </View>
  );
}
