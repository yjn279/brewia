import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { Keyboard, ScrollView, StyleSheet, useWindowDimensions, View, type HostInstance, type ScrollViewInstance, type ViewProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { requireNativeView } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Stand } from './Cell';
import { Dial } from './Dial';
import { FoldContext } from './Fade';
import { GlassContext, GlassFade, useClear } from './Glass';
import { SheetDepthContext } from './Sheet';
import { Tip } from './Tip';
import { finishTip } from './tips';

type ScreenProps = {
  children: ReactNode;
  // header は本文の上に固定する部分（上端の行 Header と、タイマーの投の数）、footer は下の帯（主ボタンと、一覧の絞り込み）。本文を送ると、どちらの後ろも通る。
  header: ReactNode;
  footer?: ReactNode;
  // footerIdle は、下の帯にいま用がないこと（書き換えのない記録の「確定」）。入力中でなければ帯を中のボタンごと消し、本文を下端まで広げる。
  footerIdle?: boolean;
  // footerThrough は、下の帯のすき間（ボタンのない所）を押した指を、後ろに見える本文に渡すこと。帯が右端の小さなボタンだけの一覧で、左に見える行を押し、引けるようにする。
  footerThrough?: boolean;
  focus?: ScreenFocus;
  // entrances は、戻る先のない画面の、左へのスワイプと右へのスワイプで行う操作。右は、なくてもよい。drag はその指の動き。数字を選んでいる間は働かず、right のあるものは、数字や文字を打っている間も働かない（引き出しを閉じる操作は、名前を打っていても働く）。
  entrances?: Entrances;
};

// 本文を送る位置。key が変わるたびに決め直し、focus がなくなると送らずに手放す。latest がなければ本文の上端。
// latest は下端まで見せたいもの（目安の面、吹き出し）で、枠に入らなければ下端が見えるまで送る。
type ScreenFocus = { key: string; latest?: RefObject<HostInstance | null> };

type Entrances = { right?: () => void; left: () => void; drag?: Drag };

// 横のスワイプの指の動き。moved は始めた位置からの横の長さ（右が正）で、指が離れるか取り消されると null。
export type Drag = (moved: number | null) => void;

// 入力の始まり（true）と終わり（false）。view は入力中に見せる範囲、id は数字の面の印で、文字の欄は添えない。
type ReportFocus = (focused: boolean, view: HostInstance, id?: string) => void;

const FocusContext = createContext<ReportFocus | null>(null);

// 文字の欄と数字の面が、置かれた Screen に入力の始まりと終わりを伝える。
export function useScreenFocus() {
  const report = useContext(FocusContext);
  if (!report) throw new Error('入力欄は Screen の中に置いてください。');
  return report;
}

// この画面が、引き出しの後ろや、閉じた引き出しの中にあること。画面の上端の時刻を押して先頭へ戻る操作は、送れる本文が 1 つのときだけ働くので、前にある本文だけが受ける。
export const BehindContext = createContext(false);

// 本文の中の部品が、自分で高さや位置を変えるときに、置かれた Screen に、隠れないようにする範囲を伝える。focus の位置は手放し、範囲が隠れていれば見えるまで送る。
const RevealContext = createContext<((view: HostInstance) => void) | null>(null);

export function useScreenReveal() {
  const reveal = useContext(RevealContext);
  if (!reveal) throw new Error('投目の表は Screen の中に置いてください。');
  return reveal;
}

// 本文の中の、押すと操作が始まる部品が、代わりに行う押し。入力中は入力を終わらせ、終わった直後は何もしない。null なら、そのまま押せる。
const PressGuardContext = createContext<(() => void) | null>(null);

export const useScreenPressGuard = () => useContext(PressGuardContext);

const ignore = () => {};

// modules/back-swipe の、中のどこから始めた横のスワイプでも受け取る面。enabled は右向き、forward は左向きを働かせる。
// 右へは、積み重ねた画面を指に付けて外し、そうでなければ onBack を呼ぶ。左へは onLeft を呼ぶ。画面を外さないスワイプの指の動きは、onDrag と onDrop で届く。
export const BackSwipe = requireNativeView<ViewProps & {
  enabled: boolean; forward: boolean; onBack?: () => void; onLeft?: () => void;
  onDrag?: (event: { nativeEvent: { moved: number } }) => void; onDrop?: () => void;
}>('BackSwipe');

// 中で始めた指では、横のスワイプが働かない View。押した指が横へずれても、押したことが消えない。
export function NoSwipeBack(props: ViewProps) {
  return <BackSwipe {...props} enabled={false} forward={false} />;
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

type FrameProps = Pick<ScreenProps, 'children' | 'header' | 'entrances'> & Pick<ViewProps, 'onTouchEnd'>;

// 上端の地。本文が後ろを通っても、端末の時刻と、上端の行の見出しが読めるように、画面の背景色を重ねる。上の安全な範囲は透かさず、行はうすく透かし、その下の space.sm で消す。
// lead は行の上に足した余白で、安全な範囲と同じく透かさない。
// 本文に触れないように、安全な範囲と lead では指を受け取る。行の範囲の指は、Frame の header の面が受け取る。
function TopGround({ lead }: { lead: number }) {
  const { colors, opacity, size, space } = useTheme();
  const { top } = useSafeAreaInsets();
  const clear = useClear();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: -top, left: 0, right: 0 }}>
      <View style={{ height: top + lead, backgroundColor: colors.background }} />
      <View pointerEvents="none" style={{ opacity: clear ? opacity.header : opacity.resting }}>
        <View style={{ height: space.headerTop + size.touch, backgroundColor: colors.background }} />
        <View style={{ height: space.sm, experimental_backgroundImage: `linear-gradient(to bottom, ${colors.background}, ${colors.background}00)` }} />
      </View>
    </View>
  );
}

// 画面の枠。header を本文（children）の手前に重ねて上に固定し、枠からはみ出した本文は、画面の端まで見せてそこで切る。上端の行に山形があれば、右へのスワイプでも同じ操作をする。山形がなければ、entrances の操作をスワイプで行う。
// 下の安全な範囲は、本文がそこまで続くように空けず、本文の終わりで空ける。
// 下から出る面には上の安全な範囲がないので、上端の行の上の余白を、左右の端と同じ幅にする。
export function Frame({ children, header, entrances, onTouchEnd }: FrameProps) {
  const theme = useTheme();
  const lead = useContext(SheetDepthContext) > 0 ? theme.space.edge - theme.space.headerTop : theme.space.none;
  const back = useRef<Back>(null);
  const [swipes, setSwipes] = useState(false);
  const setBack = useCallback((next: Back) => { back.current = next; setSwipes(next !== null); }, []);
  // 指の動きの渡し先。引いている間に entrances がなくなっても、指が離れたことは同じ所に届ける。
  const dragged = useRef<Drag>(undefined);
  return (
    <BackContext value={setBack}>
      <BackSwipe style={{ flex: 1 }} enabled={swipes || entrances?.right !== undefined} forward={entrances !== undefined}
        onBack={() => (back.current ?? entrances?.right)?.()} onLeft={() => entrances?.left()}
        onDrag={({ nativeEvent: { moved } }) => {
          dragged.current ??= entrances?.drag;
          dragged.current?.(moved);
        }}
        onDrop={() => {
          dragged.current?.(null);
          dragged.current = undefined;
        }}>
        <SafeAreaView edges={['top', 'right', 'left']} style={{ flex: 1, overflow: 'hidden', backgroundColor: theme.colors.background }} onTouchEnd={onTouchEnd}>
          <View style={{ zIndex: 1, paddingTop: lead }}>
            <TopGround lead={lead} />
            {header}
          </View>
          {children}
        </SafeAreaView>
      </BackSwipe>
    </BackContext>
  );
}

// 下の帯の「消す」。label は読み上げの名前、empty は消すものがないこと。
type Clear = { label: string; empty: boolean; onPress: () => void };
// ダイヤルか数字のキーボードで決めている数字。id は数字の面ごとの印。未入力に戻せない数字には clear がない。
type DialNumber = { id: string; clear?: Clear } & Pick<ComponentProps<typeof Dial>, 'kind' | 'label' | 'value' | 'start' | 'onChange'>;
// 選んでいる数字は画面に 1 つだけで、Screen が持つ。数字の面は select で選び、選ぶか打っている間は描くたびに show で値と変えたときの処理を渡し、leave で選択を外す。
// keep は、指を離したのが入力の部品の上なので、画面が選択を外さないようにする。close は、どの数字の選択も外す。
type ScreenDial = { selected: string | null; select: (id: string) => void; show: (number: DialNumber) => void; leave: (id: string) => void; keep: () => void; close: () => void };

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

// 「完了」で元の帯が戻った直後に、帯と用意の円が押しを受けない時間。続けて押した指が「開始」や「確定」を押さないようにする。
const GUARD_MS = 300;

// 入力中の下の帯。「完了」と、数字を未入力に戻す「消す」。
function InputButtons({ clear, onDone, onTouchEnd }: { clear?: Clear; onDone: () => void } & Pick<ViewProps, 'onTouchEnd'>) {
  const theme = useTheme();
  return (
    <NoSwipeBack onTouchEnd={onTouchEnd} style={{ flexDirection: 'row', gap: theme.space.gap }}>
      <Button label="完了" onPress={onDone} style={{ flex: 1 }} />
      {clear && <Button label="消す" accessibilityLabel={clear.label} tone="surface" disabled={clear.empty} onPress={clear.onPress} maxScale={1.3} style={{ width: theme.size.side }} />}
    </NoSwipeBack>
  );
}

// 本文の中の 1 つの文や欄に見込む、いちばん大きい高さ。5,000 字のメモを最大の文字で出すと、約 7 万になる。
const MAX_TEXT_HEIGHT = 100_000;

// 本文はスクロールし、header は本文の上に、footer は画面の下に固定する。本文は footer の上で、なければ画面の下端で終わるので、隠れずに最後まで読める。続きがあるときは、スクロールの目印を一度見せる。
// 主ボタンは、どの画面でも、端末の下端から、下の安全な範囲の高さ（space.gap より低ければ space.gap）だけ上に出す。用のない footer（footerIdle）は、中のボタンが同じ位置で消え、用ができると現れる。ボタンの後ろに地はなく、本文が続いて見える。帯のすき間を押した指は、footerThrough でなければ、本文に渡さない。
// 中身が枠に収まる本文は、指で引いても動かない。キーボードが出ている間は、引き下げて閉じられるように、収まる本文も引けて跳ね返る。
// 数字の面が選ばれている間は、主ボタンの上にダイヤルを出す。数字の面とダイヤルの外を押すか、画面を移ると選択を外す。
// 数字を選ぶか、数字や文字を打っている間は、footer の有無と footerIdle によらず帯を出し、中身を「完了」と「消す」にする。「完了」は、キーボードを閉じて選択を外す。
// その間の footer は、外さずに画面の外へ置く。高さ（タイマーの円の位置）と、吹き出しの順番を保つため。
// キーボードが出ている間は、帯をキーボードの高さだけ持ち上げ、本文はその上で終わる。
// キーボードは、本文を指で動かす（引き下げる）か、欄の外の押せない所を押すと閉じる。指がキーボードに届かない短い引き下げでも閉じる。
// 入力中の欄か選んでいる数字（または欄が指定した範囲）が、ダイヤルと帯に隠れるなら、見えるまで本文を送る。
// キーボードが閉じきったときと、そのあと本文が最初に止まったときも、直前まで入力していた欄が footer に隠れていれば、同じように送る。
// 投目の表が伝える範囲も、隠れるなら見えるまで送る。
// focus の位置へは、key が変わったときに動きを付けずに送る。そのあとも、本文を指で動かすか入力を始めるまでは、本文か枠の大きさが変わるたびに合わせ直す。
export function Screen({ children, header, footer, footerIdle = false, footerThrough = false, focus, entrances }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const behind = useContext(BehindContext);
  const [overflowing, setOverflowing] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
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
  // 本文の上（header）で動いている Fold。本文の枠を、動き終えた高さで数える。
  const [reportAbove, excessAbove] = useFolds();
  const align = useCallback(() => {
    const current = focusing.current.focus;
    if (!current) return;
    const base = inner.current?.getBoundingClientRect().top;
    const latest = current.latest?.current;
    const hidden = base === undefined || !latest ? 0 : latest.getBoundingClientRect().bottom - base - (sizes.current.viewport + excessAbove());
    const y = Math.max(0, hidden);
    if (y !== offset.current) scroll.current?.scrollTo({ y, animated: false });
  }, [excessAbove]);
  useLayoutEffect(() => {
    const key = focus?.key ?? null;
    if (key === focusing.current.key) return;
    focusing.current = { key, focus: focus ?? null };
    align();
  });
  // 見せる範囲が帯に隠れるなら、範囲の下に余白を残して、見えるまで本文を送る（本文の終わりより先へは送らない）。
  // いまの送り位置と枠の高さは、範囲と同じ時点の配置から読む。onScroll や onLayout で届く値は、枠が変わったときなどに、配置より遅れる。
  // シートの中では位置がシートの上端からの値になるので、この画面の枠の上端から数える。
  const show = useCallback((view: HostInstance | null = target.current) => {
    const range = view?.getBoundingClientRect();
    const frame = root.current?.getBoundingClientRect();
    const content = inner.current?.getBoundingClientRect();
    const viewport = inner.current?.parentElement?.getBoundingClientRect().height;
    if (!range || !frame || !content || viewport === undefined) return;
    const hidden = range.bottom - frame.top + theme.space.sm - viewport;
    if (hidden <= 0) return;
    offset.current = Math.max(0, Math.min(frame.top - content.top + hidden, content.height - viewport));
    scroll.current?.scrollTo({ y: offset.current, animated: false });
  }, [theme]);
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
      // どの画面とシートも端末の下端まであるので、画面の下端からキーボードの上端までが、この画面に重なる高さになる。
      setKeyboardHeight(Math.max(0, windowHeight - endCoordinates.screenY));
    });
    // 閉じきったときは見せるだけで、手放さない。本文のドラッグで閉じたとき、ドラッグの始まりは閉じきった知らせより後に届くことがあり、欄はそのあと指と一緒に動くため、ドラッグで本文が止まったときにもう一度見せる。
    // 本文が動いている間は送らない（動いている本文を送ると、指の動きや慣性とぶつかる）。
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      closed.current = true;
      if (!scrolling.current) show();
    });
    return () => { change.remove(); hide.remove(); };
  }, [windowHeight, show]);
  // いま入力している欄。
  const [input, setInput] = useState<{ view: HostInstance; id?: string } | null>(null);
  // 知らせが届いた時点の欄。
  const reported = useRef<{ view: HostInstance; id?: string } | null>(null);
  const reportFocus = useCallback<ReportFocus>((focused, view, id) => {
    // 欄から欄へ移ると、前の終わりと次の始まりが別々に届く。間で元の帯が出ないように、終わりは次のコマで反映する。
    if (focused) {
      reported.current = { view, id };
      setInput(reported.current);
    } else if (reported.current?.view === view) {
      reported.current = null;
      requestAnimationFrame(() => setInput(reported.current));
    }
    // 文字の欄から数字へ移ったときなどに、前の入力の終わりが、次の入力の始まりより後に届くことがある。
    if (!focused) { if (target.current === view) typing.current = false; return; }
    typing.current = true;
    focusing.current.focus = null;
    closed.current = false;
    target.current = view;
    show();
  }, [show]);
  const keepShown = useCallback((view: HostInstance) => {
    focusing.current.focus = null;
    show(view);
  }, [show]);
  const [selected, setSelected] = useState<string | null>(null);
  const [number, setNumber] = useState<DialNumber | null>(null);
  // 数字の面かダイヤルの上で指を離した。離した知らせは内側から外側へ伝わるので、内側で印を付け、いちばん外側で読んで消す。
  // 伝わるのを途中で止めると、外側のスクロールが触れられたままだと思い込み、次に押した面の指を取ってしまう。
  const kept = useRef(false);
  const dial = useMemo<ScreenDial>(() => ({
    selected, select: setSelected, show: setNumber, leave: (id) => setSelected((current) => (current === id ? null : current)), keep: () => { kept.current = true; }, close: () => setSelected(null),
  }), [selected]);
  const release = () => {
    if (!kept.current) setSelected(null);
    kept.current = false;
  };
  useFocusEffect(useCallback(() => () => setSelected(null), []));
  const turning = number !== null && number.id === selected ? number : null;
  const banded = input !== null || (Boolean(footer) && !footerIdle);
  const clear = input !== null && input.id === number?.id ? number?.clear : undefined;
  const [guarded, setGuarded] = useState(false);
  useEffect(() => {
    if (!guarded) return;
    const timer = setTimeout(() => setGuarded(false), GUARD_MS);
    return () => clearTimeout(timer);
  }, [guarded]);
  // 本文の部品に渡すので、描き直しで替えない。替わると、受け取る部品と、その中の数字の面が、描き直しを繰り返す。
  const done = useCallback(() => {
    Keyboard.dismiss();
    setSelected(null);
    setGuarded(true);
  }, []);
  // 帯の入れ物が指を受けるか。box-none は、中のボタンだけが受ける。
  const footerTouches = footerThrough ? 'box-none' : 'auto';
  useEffect(() => { if (overflowing) scroll.current?.flashScrollIndicators(); }, [overflowing]);
  const measured = () => {
    setOverflowing(sizes.current.content > sizes.current.viewport);
    align();
    reveal();
  };
  return (
    <FocusContext value={reportFocus}>
      <DialContext value={dial}>
        <Frame header={<FoldContext value={reportAbove}>{header}</FoldContext>} entrances={selected === null && (input === null || entrances?.right === undefined) ? entrances : undefined} onTouchEnd={release}>
          <View ref={root} style={{ flex: 1 }}>
            <ScrollView
              ref={scroll}
              scrollsToTop={!behind}
              innerViewRef={inner}
              style={{ overflow: 'visible' }}
              contentContainerStyle={{
                flexGrow: 1, paddingHorizontal: theme.space.edge,
                // 下の帯があれば、帯の中の上の余白と合わせて space.gap。
                paddingBottom: banded ? theme.space.gap - theme.space.md : theme.space.gap + insets.bottom,
              }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              alwaysBounceVertical={keyboardHeight > 0}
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
              <View style={{ flexGrow: 1, marginTop: -MAX_TEXT_HEIGHT }}><PressGuardContext value={input ? done : guarded ? ignore : null}><RevealContext value={keepShown}><GlassContext value={null}>{children}</GlassContext></RevealContext></PressGuardContext></View>
            </ScrollView>
            {turning && (
              // collapsable を切るのは、ダイヤルの周りを押した指を、後ろの本文に渡さずにここで受け取るため。
              <View collapsable={false} style={{ paddingHorizontal: theme.space.edge, paddingTop: theme.space.md }}>
                {/* 吹き出しの矢印を、ダイヤルの台の手前に出す。 */}
                <Tip id="dial" points="down" style={{ zIndex: 1 }} />
                <Stand>
                  <View onTouchEnd={dial.keep}>
                    <Dial kind={turning.kind} label={turning.label} value={turning.value} start={turning.start} onChange={(value) => { turning.onChange(value); finishTip('dial'); }} />
                  </View>
                </Stand>
              </View>
            )}
            <View pointerEvents={banded ? footerTouches : 'none'} style={!banded && { position: 'absolute', left: 0, right: 0, bottom: 0 }}>
              <GlassFade through={footerThrough}>
                {banded && (
                  <View pointerEvents={footerTouches} style={{ paddingHorizontal: theme.space.edge, paddingTop: theme.space.md, paddingBottom: input && keyboardHeight > 0 ? keyboardHeight + theme.space.gap : Math.max(insets.bottom, theme.space.gap) }}>
                    {input && <InputButtons clear={clear} onDone={done} onTouchEnd={dial.keep} />}
                    <View pointerEvents={input ? 'none' : 'box-none'} accessibilityElementsHidden={input !== null}
                      style={input && { position: 'absolute', top: 0, left: theme.space.edge, right: theme.space.edge, transform: [{ translateY: windowHeight }] }}>
                      {footer}
                    </View>
                    {/* collapsable を切るのは、後ろのボタンの代わりに指を受け取るため。 */}
                    {guarded && <View collapsable={false} style={StyleSheet.absoluteFill} />}
                  </View>
                )}
              </GlassFade>
            </View>
          </View>
        </Frame>
      </DialContext>
    </FocusContext>
  );
}
