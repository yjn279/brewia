import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { Keyboard, ScrollView, useWindowDimensions, View, type HostInstance, type ScrollViewInstance, type ViewProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { requireNativeView } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../theme';
import { Stand } from './Cell';
import { Dial } from './Dial';
import { FoldContext } from './Fade';
import { GlassContext, GlassFade, useClear } from './Glass';
import { Tip } from './Tip';
import { finishTip } from './tips';

type ScreenProps = {
  children: ReactNode;
  // header は本文の上に固定する部分（上端の行 Header と、タイマーの時計）、footer は下の帯（主ボタンと、一覧の絞り込み）。本文を送ると、どちらの後ろも通る。header がなければ、本文は上端から space.headerTop 空けて始まる。
  header?: ReactNode;
  footer?: ReactNode;
  // footerIdle は、下の帯にいま用がないこと（書き換えのない記録の「確定」）。帯を中のボタンごと消し、本文を下端まで広げる。
  footerIdle?: boolean;
  edges?: Edge[];
  focus?: ScreenFocus;
};

// 本文を送る位置。key が変わるたびに決め直し、focus がなくなると送らずに手放す。latest がなければ本文の上端。
// latest は下端まで見せたいもの（投目の並び、吹き出し）で、枠に入らなければ下端が見えるまで送る。slack は、上にある文字を途中で切らずに送れる量。
// それを超えるときは、pin があれば並びのどれかの行の上端を枠の上端に合わせて前の文字をすべて送り切り、なければ本文の上端から見せる。
// pin は、1 行ずつの要素が並ぶ latest のうち、必ず見せる行（終わりに rest 行を残した行）と、入れば一緒に見せる、その先の行の数（ahead）。
type ScreenFocus = { key: string; latest?: RefObject<HostInstance | null>; slack?: number; pin?: { rest: number; ahead: number } };

// 入力の始まり（true）と終わり（false）。view は入力中に見せる範囲。
type ReportFocus = (focused: boolean, view: HostInstance) => void;

const FocusContext = createContext<ReportFocus | null>(null);

// この画面の下端から端末の画面の下端までの高さ。タブのページでは下のタブの帯の高さで、Screen の中に開く面には 0 を渡す。
export const BelowScreenContext = createContext(0);

// 文字の欄と数字の面が、置かれた Screen に入力の始まりと終わりを伝える。
export function useScreenFocus() {
  const report = useContext(FocusContext);
  if (!report) throw new Error('入力欄は Screen の中に置いてください。');
  return report;
}

// modules/back-swipe の、中のどこから始めた右へのスワイプでも戻る面。積み重ねた画面は指に付けて外し、そうでなければ onBack を呼ぶ。
const BackSwipe = requireNativeView<ViewProps & { enabled: boolean; onBack?: () => void }>('BackSwipe');

// 中で始めた指では、右へのスワイプで戻らない View。押した指が横へずれても、押したことが消えない。
export function NoSwipeBack(props: ViewProps) {
  return <BackSwipe {...props} enabled={false} />;
}

type Back = (() => void) | null;

const BackContext = createContext<((back: Back) => void) | null>(null);

// 上端の行が、置かれた Screen に、右へのスワイプで行う操作を伝える。null なら、右へのスワイプでは戻らない。
export function useSwipeBack(back: Back) {
  const setBack = useContext(BackContext);
  if (!setBack) throw new Error('上端の行は Screen の中に置いてください。');
  useLayoutEffect(() => { setBack(back); });
  useLayoutEffect(() => () => setBack(null), [setBack]);
}

type FrameProps = Pick<ScreenProps, 'children' | 'header' | 'edges'> & Pick<ViewProps, 'onTouchEnd'>;

// 上端の地。本文が後ろを通っても、端末の時刻と、上端の行（row のとき）の見出しが読めるように、画面の背景色を重ねる。上の安全な範囲は透かさず、行はうすく透かし、その下の space.sm（行のない画面では space.headerTop）で消す。
// 本文に触れないように、安全な範囲では指を受け取る。行の範囲の指は、Frame の header の面が受け取る。
function TopGround({ row }: { row: boolean }) {
  const { colors, opacity, size, space } = useTheme();
  const { top } = useSafeAreaInsets();
  const clear = useClear();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: -top, left: 0, right: 0 }}>
      <View style={{ height: top, backgroundColor: colors.background }} />
      <View pointerEvents="none" style={{ opacity: row && clear ? opacity.header : opacity.resting }}>
        {row && <View style={{ height: space.headerTop + size.touch, backgroundColor: colors.background }} />}
        <View style={{ height: row ? space.sm : space.headerTop, experimental_backgroundImage: `linear-gradient(to bottom, ${colors.background}, ${colors.background}00)` }} />
      </View>
    </View>
  );
}

// 画面の枠。header を本文（children）の手前に重ねて上に固定し、枠からはみ出した本文は、画面の端まで見せてそこで切る。上端の行に山形があれば、右へのスワイプでも同じ操作をする。
// ナビゲーションが安全領域を確保する辺は edges から外す。下の安全な範囲は、本文がそこまで続くように空けず、本文の終わりで空ける。
export function Frame({ children, header, edges = ['top', 'right', 'bottom', 'left'], onTouchEnd }: FrameProps) {
  const theme = useTheme();
  const back = useRef<Back>(null);
  const [swipes, setSwipes] = useState(false);
  const setBack = useCallback((next: Back) => { back.current = next; setSwipes(next !== null); }, []);
  return (
    <BackContext value={setBack}>
      <BackSwipe style={{ flex: 1 }} enabled={swipes} onBack={() => back.current?.()}>
        <SafeAreaView edges={edges.filter((edge) => edge !== 'bottom')} style={{ flex: 1, overflow: 'hidden', backgroundColor: theme.colors.background }} onTouchEnd={onTouchEnd}>
          <View style={{ zIndex: 1 }}>
            <TopGround row={header !== undefined} />
            {header}
          </View>
          {children}
        </SafeAreaView>
      </BackSwipe>
    </BackContext>
  );
}

// ダイヤルで決めている数字。id は数字の面ごとの印。
type DialNumber = { id: string } & Pick<ComponentProps<typeof Dial>, 'kind' | 'label' | 'value' | 'onChange'>;
// 選んでいる数字は画面に 1 つだけで、Screen が持つ。数字の面は select で選び、選ばれている間は描くたびに show で値と変えたときの処理を渡し、leave で選択を外す。
// keep は、指を離したのが数字の面の上なので、画面が選択を外さないようにする。
type ScreenDial = { selected: string | null; select: (id: string) => void; show: (number: DialNumber) => void; leave: (id: string) => void; keep: () => void };

const DialContext = createContext<ScreenDial | null>(null);

export function useScreenDial() {
  const dial = useContext(DialContext);
  if (!dial) throw new Error('数字の面は Screen の中に置いてください。');
  return dial;
}

// 動いている Fold を集める。report は FoldContext に渡し、excess は、どれも動き終えるまでに減る高さの合計を返す。
function useFolds() {
  const folds = useRef(new Set<() => number>());
  const report = useCallback((fold: () => number) => {
    folds.current.add(fold);
    return () => { folds.current.delete(fold); };
  }, []);
  const excess = useCallback(() => [...folds.current].reduce((sum, fold) => sum + fold(), 0), []);
  return [report, excess] as const;
}

// 本文の中の 1 つの文や欄に見込む、いちばん大きい高さ。5,000 字のメモを最大の文字で出すと、約 7 万になる。
const MAX_TEXT_HEIGHT = 100_000;

// 本文はスクロールし、header は本文の上に、footer は画面の下に固定する。本文は footer の上で、なければ画面の下端で終わるので、隠れずに最後まで読める。続きがあるときは、スクロールの目印を一度見せる。
// 主ボタンは、下のタブの帯のある画面とない画面で同じ位置に出す。用のない footer（footerIdle）は、中のボタンが同じ位置で消え、用ができると現れる。ボタンの後ろに地はなく、本文が続いて見える。帯のすき間を押した指は、本文に渡さない。
// 数字の面が選ばれている間は、主ボタンの上にダイヤルを出す（位置を保つために、用のない footer も出す）。数字の面とダイヤルの外を押すか、画面を移ると選択を外す。
// キーボードは、本文を指で動かす（引き下げる）か、欄の外の押せない所を押すと閉じる。指がキーボードに届かない短い引き下げでも閉じる。
// 入力中の欄か選んでいる数字（または欄が指定した範囲）が、キーボードか、ダイヤルと footer に隠れるなら、見えるまで本文を送る。キーボードが出ている間は、本文の下にキーボードが重なる高さぶんの余白を足す。
// キーボードが閉じきったときと、そのあと本文が最初に止まったときも、直前まで入力していた欄が footer に隠れていれば、同じように送る。
// focus の位置へは、key が変わったときに動きを付けずに送る。そのあとも、本文を指で動かすか入力を始めるまでは、本文か枠の大きさが変わるたびに合わせ直す。
export function Screen({ children, header, footer, footerIdle = false, edges = ['top', 'right', 'bottom', 'left'], focus }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const [overflowing, setOverflowing] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardHeightNow = useRef(0);
  const below = useContext(BelowScreenContext);
  const root = useRef<HostInstance>(null);
  // 本文の枠と中身の高さ。枠の下端は、下の帯があればその上端、なければ画面の下端で、送れる最大の位置は中身と枠の差。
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
  // 合わせている位置。key が変わったときに決め、本文を指で動かすか入力を始めると手放す。
  const focusing = useRef<{ key: string | null; focus: ScreenFocus | null }>({ key: null, focus: null });
  // 行の上端を枠の上端に合わせるときに要る本文の高さ。並びが短くても、前の文字を送り切れるようにする。
  const [reach, setReach] = useState(0);
  // 本文の上（header）と、本文の中で動いている Fold。本文の枠と並びの位置を、動き終えた高さで数える。
  const [reportAbove, excessAbove] = useFolds();
  const [reportInside, excessInside] = useFolds();
  const align = useCallback(() => {
    const current = focusing.current.focus;
    if (!current) return;
    const scrollTo = (y: number) => { if (y !== offset.current) scroll.current?.scrollTo({ y, animated: false }); };
    const base = inner.current?.getBoundingClientRect().top;
    const rows = current.latest?.current;
    if (base === undefined || !rows) { setReach(0); return scrollTo(0); }
    const viewport = sizes.current.viewport + excessAbove();
    const { pin } = current;
    const lines = Array.from(rows.children);
    const must = lines.length - 1 - (pin?.rest ?? 0);
    const { bottom } = (pin ? lines[must + pin.ahead] : rows).getBoundingClientRect();
    const start = base + (pin ? excessInside() : 0);
    const hidden = bottom - start - viewport;
    const fits = hidden <= (current.slack ?? 0);
    if (fits || !pin) { setReach(0); return scrollTo(fits ? Math.max(0, hidden) : 0); }
    const tops = lines.slice(0, must + 1).map((line) => line.getBoundingClientRect().top - start);
    const y = tops.find((top) => top >= hidden) ?? tops[must];
    setReach(y + viewport);
    scrollTo(y);
  }, [excessAbove, excessInside]);
  useLayoutEffect(() => {
    const key = focus?.key ?? null;
    if (key === focusing.current.key) return;
    focusing.current = { key, focus: focus ?? null };
    align();
  });
  // 見せる範囲がキーボードか footer に隠れるなら、範囲の下に余白を残して、見えるまで本文を送る（本文の終わりより先へは送らない）。
  // いまの送り位置は、範囲と同じ時点の配置から読む。onScroll で届く値は、枠が広がって iOS が位置を詰めたときなどに、配置より遅れる。
  // シートの中では位置がシートの上端からの値になるので、この画面の枠の上端から数え、キーボードの重なりは、この画面の下端より下にある高さ（BelowScreenContext）を差し引いて求める。
  const show = useCallback(() => {
    const range = target.current?.getBoundingClientRect();
    const frame = root.current?.getBoundingClientRect();
    const content = inner.current?.getBoundingClientRect();
    if (!range || !frame || !content) return;
    const visible = Math.min(sizes.current.viewport, frame.height - Math.max(0, keyboardHeightNow.current - below));
    const hidden = range.bottom - frame.top + theme.space.sm - visible;
    if (hidden <= 0) return;
    offset.current = Math.max(0, Math.min(frame.top - content.top + hidden, content.height - sizes.current.viewport));
    scroll.current?.scrollTo({ y: offset.current, animated: false });
  }, [theme, below]);
  // 本文が止まったときに呼ぶ。キーボードが閉じきったあとなら、直前まで入力していた欄を見せて手放す。
  const settle = useCallback(() => {
    if (!closed.current) return;
    closed.current = false;
    show();
    target.current = null;
  }, [show]);
  // 入力中に、本文の枠や大きさが変わったとき（キーボードの余白が反映された、ダイヤルが出た）に呼ぶ。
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
  const reportFocus = useCallback<ReportFocus>((focused, view) => {
    // 文字の欄から数字へ移ったときなどに、前の入力の終わりが、次の入力の始まりより後に届くことがある。
    if (!focused) { if (target.current === view) typing.current = false; return; }
    typing.current = true;
    focusing.current.focus = null;
    closed.current = false;
    target.current = view;
    show();
  }, [show]);
  const [selected, setSelected] = useState<string | null>(null);
  const [number, setNumber] = useState<DialNumber | null>(null);
  // 数字の面かダイヤルの上で指を離した。離した知らせは内側から外側へ伝わるので、内側で印を付け、いちばん外側で読んで消す。
  // 伝わるのを途中で止めると、外側のスクロールが触れられたままだと思い込み、次に押した面の指を取ってしまう。
  const kept = useRef(false);
  const dial = useMemo<ScreenDial>(() => ({
    selected, select: setSelected, show: setNumber, leave: (id) => setSelected((current) => (current === id ? null : current)), keep: () => { kept.current = true; },
  }), [selected]);
  const release = () => {
    if (!kept.current) setSelected(null);
    kept.current = false;
  };
  useFocusEffect(useCallback(() => () => setSelected(null), []));
  const turning = number !== null && number.id === selected ? number : null;
  const banded = Boolean(footer) && (!footerIdle || turning !== null);
  // 下のタブの帯がない画面は、端末の下端まで使う。
  const toEdge = edges.includes('bottom');
  useEffect(() => { if (overflowing) scroll.current?.flashScrollIndicators(); }, [overflowing]);
  const measured = () => {
    setOverflowing(sizes.current.content > sizes.current.viewport);
    align();
    reveal();
  };
  return (
    <FocusContext value={reportFocus}>
      <DialContext value={dial}>
        <BelowScreenContext value={0}>
          <Frame header={header !== undefined ? <FoldContext value={reportAbove}>{header}</FoldContext> : undefined} edges={edges} onTouchEnd={release}>
            <View ref={root} style={{ flex: 1 }}>
              <ScrollView
                ref={scroll}
                innerViewRef={inner}
                style={{ overflow: 'visible' }}
                contentContainerStyle={{
                  flexGrow: 1, minHeight: reach, paddingHorizontal: theme.space.edge, paddingTop: header === undefined ? theme.space.headerTop : theme.space.none,
                  paddingBottom: theme.space.lg + (toEdge && !banded ? insets.bottom : 0) + Math.max(0, keyboardHeight - below),
                }}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                automaticallyAdjustContentInsets={false}
                contentInsetAdjustmentBehavior="never"
                scrollEventThrottle={16}
                onLayout={({ nativeEvent: { layout } }) => {
                  sizes.current.viewport = layout.height;
                  measured();
                }}
                onContentSizeChange={(_, content) => {
                  sizes.current.content = content;
                  measured();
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
                onScroll={(event) => { offset.current = event.nativeEvent.contentOffset.y; }}
              >
                {/* 上端の行と帯の後ろに続きを見せる overflow: 'visible' では、本文の中の文や欄が、枠に入る高さまでしか数えられず、枠より長い文があると終わりまで送れない。空きを先に置き、本文を同じだけ上へ戻すと、その高さまで数えられる。 */}
                <View style={{ height: MAX_TEXT_HEIGHT }} />
                <View style={{ flexGrow: 1, marginTop: -MAX_TEXT_HEIGHT }}><GlassContext value={null}><FoldContext value={reportInside}>{children}</FoldContext></GlassContext></View>
              </ScrollView>
              {turning && (
                // collapsable を切るのは、ダイヤルの周りを押した指を、後ろの本文に渡さずにここで受け取るため。
                <View collapsable={false} style={{ paddingHorizontal: theme.space.edge, paddingTop: theme.space.md }}>
                  {/* 吹き出しの矢印を、ダイヤルの台の手前に出す。 */}
                  <Tip id="dial" points="down" style={{ zIndex: 1 }} />
                  <Stand>
                    <View onTouchEnd={dial.keep}>
                      <Dial kind={turning.kind} label={turning.label} value={turning.value} onChange={(value) => { turning.onChange(value); finishTip('dial'); }} />
                    </View>
                  </Stand>
                </View>
              )}
              {footer && (
                <View pointerEvents={banded ? 'auto' : 'none'} style={!banded && { position: 'absolute', left: 0, right: 0, bottom: 0 }}>
                  <GlassFade>
                    {banded && (
                      <View style={{ paddingHorizontal: theme.space.edge, paddingTop: theme.space.md, paddingBottom: theme.space.md + (toEdge ? theme.size.touch + insets.bottom : 0) }}>
                        {footer}
                      </View>
                    )}
                  </GlassFade>
                </View>
              )}
            </View>
          </Frame>
        </BelowScreenContext>
      </DialContext>
    </FocusContext>
  );
}
