import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, ScrollView, TextInput, useWindowDimensions, View, type HostInstance, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

type ScreenProps = {
  children: ReactNode;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
};

type ReportFocus = (focused: boolean, target?: HostInstance | null) => void;

const FocusContext = createContext<ReportFocus | null>(null);
const ScrollLockContext = createContext<((locked: boolean) => void) | null>(null);

// 入力欄が、置かれた Screen に入力の始まりと終わりを伝える。target は入力中に見せる範囲で、省略すると入力中の欄そのもの。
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
// キーボードは、本文を指で動かす（引き下げる）か、欄の外の押せない所を押すと閉じる。指がキーボードに届かない短い引き下げでも閉じる。
// キーボードが出ている間は本文の下にキーボードの高さぶんの余白を足し、この画面の入力中の欄（または欄が指定した範囲）が、キーボードか footer に隠れるなら、見えるまで本文を送る。
// キーボードが閉じきったときと、そのあと本文が最初に止まったときも、直前まで入力していた欄が footer に隠れていれば、同じように送る。
// ナビゲーションが安全領域を確保する辺は edges から外す。
export function Screen({ children, footer, edges = ['top', 'right', 'bottom', 'left'], contentStyle }: ScreenProps) {
  const theme = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const [metrics, setMetrics] = useState({ viewport: 0, content: 0, offset: 0 });
  const overflowing = metrics.content > metrics.viewport;
  const more = metrics.content - metrics.offset - metrics.viewport > theme.space.xs;
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardHeightNow = useRef(0);
  const root = useRef<HostInstance>(null);
  // 本文の枠の下端（この画面の上端から）。footer の上端にあたる。
  const viewportBottom = useRef(0);
  // 送れる最大の位置（本文の高さ − 枠の高さ）。
  const sizes = useRef({ viewport: 0, content: 0 });
  const offset = useRef(0);
  const typing = useRef(false);
  // 本文が指で動かされているか、指を離したあと動き続けているか。
  const scrolling = useRef(false);
  // 見せる範囲。入力を始めたときに決め、キーボードが閉じたあと本文が最初に止まるまで持つ。
  const target = useRef<HostInstance | null>(null);
  // 見せる範囲がキーボードか footer に隠れるなら、範囲の下に誤りの語句 1 行ぶんと余白を残して、見えるまで本文を送る（本文の終わりより先へは送らない）。
  // シートの中では位置がシートの上端からの値になるので、キーボードの上端も、画面の下端に接するこの画面の下端から求める。
  const show = useCallback(() => {
    const range = target.current;
    if (!range) return;
    const below = theme.space.sm + theme.typography.caption.lineHeight * fontScale + theme.space.lg;
    root.current?.measureInWindow((_rootX, rootY, _rootWidth, rootHeight) => {
      range.measureInWindow((_x, y, _width, height) => {
        const visibleBottom = Math.min(rootY + viewportBottom.current, rootY + rootHeight - keyboardHeightNow.current);
        const hidden = y + height + below - visibleBottom;
        if (hidden <= 0) return;
        offset.current = Math.max(0, Math.min(offset.current + hidden, sizes.current.content - sizes.current.viewport));
        scroll.current?.scrollTo({ y: offset.current, animated: false });
      });
    });
  }, [theme, fontScale]);
  // 本文が止まったときに呼ぶ。キーボードが閉じていれば、直前まで入力していた欄を見せて手放す。
  const settle = useCallback(() => {
    if (keyboardHeightNow.current > 0) return;
    show();
    target.current = null;
  }, [show]);
  // 入力中に、本文の枠や大きさが変わったとき（キーボードの余白が反映された、誤りの語句が出た）に呼ぶ。
  const reveal = useCallback(() => { if (typing.current) show(); }, [show]);
  useEffect(() => {
    const change = Keyboard.addListener('keyboardWillChangeFrame', ({ endCoordinates }) => {
      const height = Math.max(0, windowHeight - endCoordinates.screenY);
      keyboardHeightNow.current = height;
      setKeyboardHeight(height);
    });
    // 閉じきったときは見せるだけで、手放さない。本文のドラッグで閉じたとき、ドラッグの始まりは閉じきった知らせより後に届くことがあり、欄はそのあと指と一緒に動くため、ドラッグで本文が止まったときにもう一度見せる。
    // 本文が動いている間は送らない（動いている本文を送ると、指の動きや慣性とぶつかる）。
    const hide = Keyboard.addListener('keyboardDidHide', () => { if (!scrolling.current) show(); });
    return () => { change.remove(); hide.remove(); };
  }, [windowHeight, show]);
  const reportFocus = useCallback<ReportFocus>((focused, range) => {
    typing.current = focused;
    if (!focused) return;
    target.current = range ?? TextInput.State.currentlyFocusedInput() ?? null;
    show();
  }, [show]);
  const [scrollLocked, setScrollLocked] = useState(false);
  useEffect(() => { if (overflowing) scroll.current?.flashScrollIndicators(); }, [overflowing]);
  return (
    <FocusContext value={reportFocus}>
      <ScrollLockContext value={setScrollLocked}>
        <SafeAreaView ref={root} edges={edges} style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <ScrollView
            ref={scroll}
            scrollEnabled={!scrollLocked}
            contentContainerStyle={[{ flexGrow: 1, paddingHorizontal: theme.space.xl, paddingTop: theme.space.lg, paddingBottom: theme.space.xxl + keyboardHeight, gap: theme.space.xl }, contentStyle]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            scrollEventThrottle={16}
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              viewportBottom.current = y + height;
              sizes.current.viewport = height;
              setMetrics((current) => ({ ...current, viewport: height }));
              reveal();
            }}
            onContentSizeChange={(_, content) => { sizes.current.content = content; setMetrics((current) => ({ ...current, content })); reveal(); }}
            onScrollBeginDrag={() => { scrolling.current = true; }}
            onScrollEndDrag={(event) => {
              // 離したときに速さがなく、端を越えていなければ、本文はそこで止まる。そうでなければ慣性か跳ね返りで動き、止まると onMomentumScrollEnd が届く。
              const { contentOffset, velocity } = event.nativeEvent;
              const resting = velocity?.y === 0 && contentOffset.y >= 0 && contentOffset.y <= sizes.current.content - sizes.current.viewport;
              if (!resting) return;
              scrolling.current = false;
              settle();
            }}
            onMomentumScrollBegin={() => { scrolling.current = true; }}
            onMomentumScrollEnd={() => { scrolling.current = false; settle(); }}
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
