import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, ScrollView, TextInput, useWindowDimensions, View, type HostInstance, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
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
// キーボードが出ている間は本文の下にキーボードの高さぶんの余白を足し、この画面の入力中の欄が隠れるなら、欄がキーボードの上に見えるまで本文を送る。閉じると、開く前の位置に戻す。
// 数字のキーボードには閉じるキーがないので、この画面の欄に入力している間は、画面の上にキーボードを閉じるアイコンボタンを出す。
// ナビゲーションが安全領域を確保する辺は edges から外す。
export function Screen({ children, footer, edges = ['top', 'right', 'bottom', 'left'], contentStyle }: ScreenProps) {
  const theme = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const [metrics, setMetrics] = useState({ viewport: 0, content: 0, offset: 0 });
  const overflowing = metrics.content > metrics.viewport;
  const more = metrics.content - metrics.offset - metrics.viewport > theme.space.xs;
  const [typing, setTyping] = useState(false);
  const typingNow = useRef(false);
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardHeightNow = useRef(0);
  const root = useRef<HostInstance>(null);
  const offset = useRef(0);
  const offsetBeforeKeyboard = useRef<number | null>(null);
  // 入力中の欄がこの画面にあってキーボードに隠れるなら、欄の下に誤りの語句 1 行ぶんと余白を残して、キーボードの上に来るまで本文を送る。
  // シートの中では位置がシートの上端からの値になるので、キーボードの上端も、画面の下端に接するこの画面の下端から求める。
  // 入力の始まりと、本文の枠や大きさが変わったとき（閉じるボタンが出た、キーボードの余白が反映された、誤りの語句が出た）に呼ぶ。
  const reveal = useCallback(() => {
    const input = TextInput.State.currentlyFocusedInput();
    if (!typingNow.current || !input) return;
    const below = theme.space.sm + theme.typography.caption.lineHeight * fontScale + theme.space.lg;
    root.current?.measureInWindow((_rootX, rootY, _rootWidth, rootHeight) => {
      input.measureInWindow((_x, y, _width, height) => {
        const hidden = y + height + below - (rootY + rootHeight - keyboardHeightNow.current);
        if (hidden <= 0) return;
        offset.current += hidden;
        scroll.current?.scrollTo({ y: offset.current, animated: false });
      });
    });
  }, [theme, fontScale]);
  // キーボードが出るときの本文の位置を覚え、閉じるときにその位置へ戻す。
  useEffect(() => {
    const change = Keyboard.addListener('keyboardWillChangeFrame', ({ endCoordinates }) => {
      const height = Math.max(0, windowHeight - endCoordinates.screenY);
      if (height > 0) {
        offsetBeforeKeyboard.current ??= offset.current;
      } else if (offsetBeforeKeyboard.current !== null) {
        scroll.current?.scrollTo({ y: offsetBeforeKeyboard.current, animated: false });
        offsetBeforeKeyboard.current = null;
      }
      keyboardHeightNow.current = height;
      setKeyboardHeight(height);
    });
    return () => change.remove();
  }, [windowHeight]);
  const reportFocus = useCallback((focused: boolean) => {
    typingNow.current = focused;
    setTyping(focused);
    if (focused) reveal();
  }, [reveal]);
  const [scrollLocked, setScrollLocked] = useState(false);
  useEffect(() => { if (overflowing) scroll.current?.flashScrollIndicators(); }, [overflowing]);
  return (
    <FocusContext value={reportFocus}>
      <ScrollLockContext value={setScrollLocked}>
        <SafeAreaView ref={root} edges={edges} style={{ flex: 1, backgroundColor: theme.colors.background }}>
          {typing && (
            <View style={{ alignItems: 'flex-end', paddingHorizontal: theme.space.lg, borderBottomWidth: theme.borderWidth.regular, borderBottomColor: theme.colors.divider }}>
              <IconButton icon="keyboard" label="キーボードを閉じる" onPress={Keyboard.dismiss} />
            </View>
          )}
          <ScrollView
            ref={scroll}
            scrollEnabled={!scrollLocked}
            contentContainerStyle={[{ flexGrow: 1, paddingHorizontal: theme.space.xl, paddingTop: theme.space.lg, paddingBottom: theme.space.xxl + keyboardHeight, gap: theme.space.xl }, contentStyle]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            scrollEventThrottle={16}
            onLayout={(event) => { const viewport = event.nativeEvent.layout.height; setMetrics((current) => ({ ...current, viewport })); reveal(); }}
            onContentSizeChange={(_, content) => { setMetrics((current) => ({ ...current, content })); reveal(); }}
            onScroll={(event) => { const y = event.nativeEvent.contentOffset.y; offset.current = y; setMetrics((current) => ({ ...current, offset: y })); }}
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
