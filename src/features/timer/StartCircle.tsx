import { useRef, type ReactNode } from 'react';
import { Pressable, type GestureResponderEvent, type HostInstance, type NativeTouchEvent } from 'react-native';
import { formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';

// 用意の円を、押すと「開始」と同じく計り始める範囲にする。円の外の四隅で離した指と、押した所からはっきり動いた指は、押したことにしない。
// 本文を送れない画面では、縦や斜めに払った指も押したことになるため。横に引いた指は、横のスワイプが取り上げる。
// 読み上げで押すと円の中心が押されるので、同じように働く。disabled は押せないときで、中身をそのまま読み上げる。
export function StartCircle({ diameter, disabled, busy, onPress, children }: {
  diameter: number; disabled: boolean; busy: boolean; onPress: () => void; children: ReactNode;
}) {
  const { opacity, size } = useTheme();
  const circle = useRef<HostInstance>(null);
  const from = useRef<Pick<NativeTouchEvent, 'pageX' | 'pageY'>>(null);
  const press = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
    const { left, top } = circle.current!.getBoundingClientRect();
    const radius = diameter / 2;
    if (Math.hypot(pageX - left - radius, pageY - top - radius) > radius) return;
    if (from.current && Math.hypot(pageX - from.current.pageX, pageY - from.current.pageY) > size.tapSlop) return;
    onPress();
  };
  return (
    <Pressable ref={circle} accessible={!disabled} accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel={`経過時間 ${formatClock(0)}`}
      accessibilityHint="開始。計測を始め、1 投目の注ぎ始めを記録します" accessibilityState={{ busy }} disabled={disabled || busy}
      onPressIn={({ nativeEvent }) => { from.current = nativeEvent; }} onPress={press}
      style={({ pressed }) => ({ opacity: pressed ? opacity.pressed : opacity.resting })}>
      {children}
    </Pressable>
  );
}
