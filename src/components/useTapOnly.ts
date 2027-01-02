import { useRef } from 'react';
import type { GestureResponderEvent, NativeTouchEvent } from 'react-native';
import { useTheme } from '../theme';

// 大きな押せる範囲で、押した所から離した所までがはっきり離れた指を、押したことにしないための決まり。
// onPressIn を Pressable に渡し、onPress の中で moved が true なら何もしない。
export function useTapOnly() {
  const { size } = useTheme();
  const from = useRef<Pick<NativeTouchEvent, 'pageX' | 'pageY'>>(null);
  return {
    onPressIn: ({ nativeEvent }: GestureResponderEvent) => { from.current = nativeEvent; },
    moved: ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => from.current !== null && Math.hypot(pageX - from.current.pageX, pageY - from.current.pageY) > size.tapSlop,
  };
}
