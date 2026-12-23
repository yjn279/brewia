import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Keyboard, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type HostInstance, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

type ScreenProps = {
  children: ReactNode;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  focus?: ScreenFocus;
};

// 本文で見せる範囲。key は範囲を決め直すたびに変える。range は範囲の上端と下端の要素で、null なら本文の上端。animated は送る動きを付けるか。
type ScreenFocus = {
  key: string;
  range: readonly [RefObject<HostInstance | null>, RefObject<HostInstance | null>] | null;
  animated: boolean;
};

type ReportFocus = (focused: boolean, target?: HostInstance | null) => void;

const FocusContext = createContext<ReportFocus | null>(null);

// この画面の下端から端末の画面の下端までの高さ。タブのページでは下のタブの帯の高さで、Screen の中に開く面には 0 を渡す。
export const BelowScreenContext = createContext(0);

// 入力欄が、置かれた Screen に入力の始まりと終わりを伝える。target は入力中に見せる範囲で、省略すると入力中の欄そのもの。
export function useScreenFocus() {
  const report = useContext(FocusContext);
  if (!report) throw new Error('入力欄は Screen の中に置いてください。');
  return report;
}

// 本文はスクロールし、footer は画面の下に固定する。本文は footer の上で終わるので、隠れずに最後まで読める。
// 本文に続きがあるときは footer の上に区切り線を出し、スクロールの目印も一度見せる。
// キーボードは、本文を指で動かす（引き下げる）か、欄の外の押せない所を押すと閉じる。指がキーボードに届かない短い引き下げでも閉じる。
// キーボードが出ている間は本文の下に、キーボードがこの画面に重なる高さぶんの余白を足し、この画面の入力中の欄（または欄が指定した範囲）が、キーボードか footer に隠れるなら、見えるまで本文を送る。
// キーボードが閉じきったときと、そのあと本文が最初に止まったときも、直前まで入力していた欄が footer に隠れていれば、同じように送る。
// focus の key が変わると、範囲の上下に余白（space.lg）を残して範囲が見える位置まで本文を送る。範囲が枠に入りきらなければ、範囲の上端を枠の上端に合わせる。
// そのあとも、本文を指で動かすか入力を始めるまでは、本文か枠の大きさが変わるたびに合わせ直す。最初の 1 回は動きを付けない。
// ナビゲーションが安全領域を確保する辺は edges から外す。
export function Screen({ children, footer, edges = ['top', 'right', 'bottom', 'left'], contentStyle, focus }: ScreenProps) {
  const theme = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const [metrics, setMetrics] = useState({ viewport: 0, content: 0, offset: 0 });
  const overflowing = metrics.content > metrics.viewport;
  const more = metrics.content - metrics.offset - metrics.viewport > theme.space.xs;
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardHeightNow = useRef(0);
  const below = useContext(BelowScreenContext);
  const { paddingBottom = theme.space.xxl, ...container } = { flexGrow: 1, paddingHorizontal: theme.space.xl, paddingTop: theme.space.lg, gap: theme.space.xl, ...StyleSheet.flatten(contentStyle) };
  if (typeof paddingBottom !== 'number') throw new Error('本文の下の余白は数で指定してください。');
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
  // キーボードが閉じきってから、本文がまだ止まっていない間。入力を始めた直後（キーボードが出る前）の止まりでは手放さないため。
  const closed = useRef(false);
  const inner = useRef<HostInstance>(null);
  // 合わせている範囲。key が変わったときに決め、本文を指で動かすか入力を始めると手放す。
  const focusing = useRef<{ key: string | null; focus: ScreenFocus | null; animated: boolean }>({ key: null, focus: null, animated: false });
  const align = useCallback(() => {
    const { focus: current, animated } = focusing.current;
    if (!current) return;
    const scrollTo = (y: number) => { if (y !== offset.current) scroll.current?.scrollTo({ y, animated }); };
    if (!current.range) return scrollTo(0);
    const [top, bottom] = current.range.map((range) => range.current);
    const base = inner.current;
    if (!top || !bottom || !base) return;
    const margin = theme.space.lg;
    top.measureLayout(base, (_x, topY) => {
      bottom.measureLayout(base, (_bottomX, bottomY, _width, height) => {
        scrollTo(Math.max(0, Math.min(topY - margin, bottomY + height + margin - sizes.current.viewport)));
      });
    });
  }, [theme]);
  useLayoutEffect(() => {
    if (!focus || focus.key === focusing.current.key) return;
    focusing.current = { key: focus.key, focus, animated: focus.animated && focusing.current.key !== null };
    align();
  });
  // 見せる範囲がキーボードか footer に隠れるなら、範囲の下に誤りの語句 1 行ぶんと余白を残して、見えるまで本文を送る（本文の終わりより先へは送らない）。
  // シートの中では位置がシートの上端からの値になるので、キーボードの上端も、この画面の下端から、その下にある高さ（BelowScreenContext）を差し引いて求める。
  const show = useCallback(() => {
    const range = target.current;
    if (!range) return;
    const margin = theme.space.sm + theme.typography.caption.lineHeight * fontScale + theme.space.lg;
    root.current?.measureInWindow((_rootX, rootY, _rootWidth, rootHeight) => {
      range.measureInWindow((_x, y, _width, height) => {
        const visibleBottom = Math.min(rootY + viewportBottom.current, rootY + rootHeight - Math.max(0, keyboardHeightNow.current - below));
        const hidden = y + height + margin - visibleBottom;
        if (hidden <= 0) return;
        offset.current = Math.max(0, Math.min(offset.current + hidden, sizes.current.content - sizes.current.viewport));
        scroll.current?.scrollTo({ y: offset.current, animated: false });
      });
    });
  }, [theme, fontScale, below]);
  // 本文が止まったときに呼ぶ。キーボードが閉じきったあとなら、直前まで入力していた欄を見せて手放す。
  const settle = useCallback(() => {
    if (!closed.current) return;
    closed.current = false;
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
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      closed.current = true;
      if (!scrolling.current) show();
    });
    return () => { change.remove(); hide.remove(); };
  }, [windowHeight, show]);
  const reportFocus = useCallback<ReportFocus>((focused, range) => {
    typing.current = focused;
    if (!focused) return;
    focusing.current.focus = null;
    closed.current = false;
    target.current = range ?? TextInput.State.currentlyFocusedInput() ?? null;
    show();
  }, [show]);
  useEffect(() => { if (overflowing) scroll.current?.flashScrollIndicators(); }, [overflowing]);
  return (
    <FocusContext value={reportFocus}>
      <BelowScreenContext value={0}>
        <SafeAreaView ref={root} edges={edges} style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <ScrollView
            ref={scroll}
            innerViewRef={inner}
            contentContainerStyle={{ ...container, paddingBottom: paddingBottom + Math.max(0, keyboardHeight - below) }}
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
              align();
              reveal();
            }}
            onContentSizeChange={(_, content) => {
              sizes.current.content = content;
              setMetrics((current) => ({ ...current, content }));
              align();
              reveal();
            }}
            onScrollBeginDrag={() => { scrolling.current = true; focusing.current.focus = null; }}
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
      </BelowScreenContext>
    </FocusContext>
  );
}
