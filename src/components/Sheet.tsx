import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react';
import { Animated, Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { concealed, useKept, useProgress } from './Fade';
import { useHoldImport } from './imports';
import { coverTips } from './tips';

// 置いてある面の深さ。画面は 0 で、下から出る面の中身は、その面を置いた所より 1 深い。
export const SheetDepthContext = createContext(0);

// 下から出る面。下へのスワイプと読み上げの戻る操作では閉じずに onClose を呼び、使う側が open を下ろすと閉じる。onClosed は閉じきったとき。
// 開いているあいだは、並びや欄が指の下で変わらないように、同期で届いた記録を取り込まず、面より後ろの吹き出しを出さない。
export function Sheet({ open, onClose, onClosed, children }: { open: boolean; onClose: () => void; onClosed?: () => void; children: ReactNode }) {
  useHoldImport(open);
  const depth = useContext(SheetDepthContext) + 1;
  useLayoutEffect(() => (open ? coverTips(depth) : undefined), [open, depth]);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onDismiss={onClosed}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <SheetDepthContext value={depth}>{children}</SheetDepthContext>
      </SafeAreaProvider>
    </Modal>
  );
}

// 下から出る面の 2 枚の中身のうち、いま見せているほうか。見せていないほうの吹き出しを出さないために使う。
export const FrontContext = createContext(true);

// 面はそのままで、中身だけが横に替わる 2 枚。next があるあいだは、それが右からすべって入り、children は同時に左へ出る。next がなくなると逆に戻る。「視差効果を減らす」では動かさない。
export function SheetPages({ children, next }: { children: ReactNode; next: ReactNode }) {
  const { width } = useWindowDimensions();
  const [forward, content] = useKept(next);
  const progress = useProgress(forward);
  const from = (start: number) => ({ transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [start, start - width] }) }] });
  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <Animated.View {...concealed(forward)} style={[{ flex: 1 }, from(0)]}><FrontContext value={!forward}>{children}</FrontContext></Animated.View>
      <Animated.View {...concealed(!forward)} style={[StyleSheet.absoluteFill, from(width)]}><FrontContext value={forward}>{content}</FrontContext></Animated.View>
    </View>
  );
}
