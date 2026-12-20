import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, ScrollView, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { IconButton } from './Icon';

type ScreenProps = {
  children: ReactNode;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
};

const FocusContext = createContext<((focused: boolean) => void) | null>(null);
const ScrollLockContext = createContext<((locked: boolean) => void) | null>(null);

// 入力欄が、置かれた Screen に入力中かどうかを伝える。
export function useScreenFocus() {
  const report = useContext(FocusContext);
  if (!report) throw new Error('入力欄は Screen の中に置いてください。');
  return report;
}

// 指で動かす部品が、触れている間だけ、置かれた Screen の縦のスクロールを止める。
export function useScrollLock() {
  const lock = useContext(ScrollLockContext);
  if (!lock) throw new Error('スクロールを止める部品は Screen の中に置いてください。');
  return lock;
}

// 本文はスクロールし、footer は画面の下に固定する。本文は footer の上で終わるので、隠れずに最後まで読める。
// 本文に続きがあるときは footer の上に区切り線を出し、スクロールの目印も一度見せる。
// キーボードが出ると、本文の下に余白が足され、入力中の欄がキーボードの上に来る。
// 数字のキーボードには閉じるキーがないので、この画面の欄に入力している間は、画面の上にキーボードを閉じるアイコンボタンを出す。
// ナビゲーションが安全領域を確保する辺は edges から外す。
export function Screen({ children, footer, edges = ['top', 'right', 'bottom', 'left'], contentStyle }: ScreenProps) {
  const theme = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const [metrics, setMetrics] = useState({ viewport: 0, content: 0, offset: 0 });
  const overflowing = metrics.content > metrics.viewport;
  const more = metrics.content - metrics.offset - metrics.viewport > theme.space.xs;
  const [typing, setTyping] = useState(false);
  const [scrollLocked, setScrollLocked] = useState(false);
  useEffect(() => { if (overflowing) scroll.current?.flashScrollIndicators(); }, [overflowing]);
  return (
    <FocusContext value={setTyping}>
      <ScrollLockContext value={setScrollLocked}>
        <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: theme.colors.background }}>
          {typing && (
            <View style={{ alignItems: 'flex-end', paddingHorizontal: theme.space.lg, borderBottomWidth: theme.borderWidth.regular, borderBottomColor: theme.colors.divider }}>
              <IconButton icon="keyboard" label="キーボードを閉じる" onPress={Keyboard.dismiss} />
            </View>
          )}
          <ScrollView
            ref={scroll}
            scrollEnabled={!scrollLocked}
            contentContainerStyle={[{ flexGrow: 1, paddingHorizontal: theme.space.xl, paddingTop: theme.space.lg, paddingBottom: theme.space.xxl, gap: theme.space.xl }, contentStyle]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            scrollEventThrottle={16}
            onLayout={(event) => { const viewport = event.nativeEvent.layout.height; setMetrics((current) => ({ ...current, viewport })); }}
            onContentSizeChange={(_, content) => setMetrics((current) => ({ ...current, content }))}
            onScroll={(event) => { const offset = event.nativeEvent.contentOffset.y; setMetrics((current) => ({ ...current, offset })); }}
          >
            {children}
          </ScrollView>
          {footer && (
            <View style={{
              paddingHorizontal: theme.space.xl, paddingTop: theme.space.sm, paddingBottom: theme.space.lg, gap: theme.space.sm, backgroundColor: theme.colors.background,
              borderTopWidth: theme.borderWidth.regular, borderTopColor: more ? theme.colors.divider : theme.colors.background,
            }}>{footer}</View>
          )}
        </SafeAreaView>
      </ScrollLockContext>
    </FocusContext>
  );
}
