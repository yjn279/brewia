import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Animated, Keyboard, Pressable, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import GuideStorage from 'expo-sqlite/kv-store';
import { AppText, Button, Fade } from '@/components';
import { BelowScreenContext } from '@/components/Screen';
import { listPeople } from '@/db';
import { personOf, SELF_ID } from '@/domain/people';
import type { Person, Taste } from '@/domain/types';
import { useTheme } from '@/theme';
import { markGuideDone } from './done';
import { PRACTICE_CONDITIONS } from './model';
import { NextPage, NumbersPage, PeoplePage, PoursPage, TastePage, type PageState } from './pages';

const PAGES = 5;

// 横に送る 5 ページの案内。本物の部品に触りながら、一杯の流れを 1 つずつ見せる。前のページで触った結果を、次のページで使う。
// 上の行と主ボタンは動かず、1 文と部品だけが指に付いて動く。
// 初回は起動したときの最初の画面で、終えるとタイマーに替わる。「使い方」から開いたときは、もとの画面へ戻る。
export default function GuideScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const dragging = useRef(false);
  const leaving = useRef(false);
  const [offset] = useState(() => new Animated.Value(0));
  // page はいまのページで、主ボタンを押した時点で進む。rested は、送りが止まって見えているページ。
  const [page, setPage] = useState(0);
  const [rested, setRested] = useState(0);
  const [touched, setTouched] = useState<readonly number[]>([]);
  const [footerHeight, setFooterHeight] = useState(0);
  const [conditions, setConditions] = useState(PRACTICE_CONDITIONS);
  const [taste, setTaste] = useState<Taste | null>(null);
  // 読み込むまでは、名前を決めていない自分だけとみなす。
  const [people, setPeople] = useState<Person[]>([{ id: SELF_ID, name: '', counts: [] }]);
  const self = personOf(people, SELF_ID);
  const loadPeople = useCallback(async () => {
    try { setPeople(await listPeople()); }
    catch (cause) { console.error('名前を読み込めませんでした。', cause); }
  }, []);
  useFocusEffect(useCallback(() => { void loadPeople(); }, [loadPeople]));

  const settle = ({ nativeEvent: { contentOffset } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.min(Math.max(Math.round(contentOffset.x / width), 0), PAGES - 1);
    setRested(next);
    if (dragging.current) setPage(next);
    dragging.current = false;
  };
  const go = (next: number) => {
    dragging.current = false;
    Keyboard.dismiss();
    setPage(next);
    scroll.current?.scrollTo({ x: next * width, y: 0, animated: true });
  };
  async function leave() {
    if (leaving.current) return;
    leaving.current = true;
    Keyboard.dismiss();
    try {
      await markGuideDone(GuideStorage);
    } catch (cause) {
      console.error('案内を終えた印を残せませんでした。', cause);
    }
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  const stateOf = (index: number): PageState => {
    const current = page === index && rested === index;
    return { current, hint: current && !touched.includes(index), onTouch: () => setTouched((before) => (before.includes(index) ? before : [...before, index])) };
  };
  // 離れたページは作り直し、時計とダイヤルと反映を、次に来たときに初めから始める。
  const visit = (index: number) => (page === index || rested === index ? 'here' : 'away');
  const pages: ReactNode[] = [
    <NumbersPage key={visit(0)} {...stateOf(0)} conditions={conditions} onChange={(field, value) => setConditions((before) => ({ ...before, [field]: value }))} />,
    <PoursPage key={visit(1)} {...stateOf(1)} />,
    <TastePage key="taste" {...stateOf(2)} self={self} taste={taste} onChange={setTaste} />,
    <NextPage key={JSON.stringify([visit(3), conditions, taste])} {...stateOf(3)} conditions={conditions} taste={taste} />,
    <PeoplePage key="people" {...stateOf(4)} self={self} others={people.filter(({ id }) => id !== SELF_ID)} onRenamed={loadPeople} taste={taste} onChange={setTaste} />,
  ];
  const last = page === PAGES - 1;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: theme.size.touch, paddingLeft: theme.space.edge }}>
        <PageDots page={page} offset={offset} width={width} />
        <Fade>
          {!last && (
            <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" onPress={() => { void leave(); }}
              style={({ pressed }) => ({ minHeight: theme.size.touch, justifyContent: 'center', paddingHorizontal: theme.space.edge, opacity: pressed ? theme.opacity.pressed : theme.opacity.resting })}>
              <AppText tone="textMuted" maxScale={theme.maxFontScale.button}>とばす</AppText>
            </Pressable>
          )}
        </Fade>
      </View>
      <BelowScreenContext value={footerHeight + insets.bottom}>
        <Animated.ScrollView
          ref={scroll}
          horizontal
          pagingEnabled
          directionalLockEnabled
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsHorizontalScrollIndicator={false}
          scrollsToTop={false}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: offset } } }], { useNativeDriver: true })}
          onScrollBeginDrag={() => { dragging.current = true; }}
          onScrollEndDrag={(event) => {
            // 指を離したときにページにそろっていれば、減速が起きないので、ここで止まったとみなす。
            const { x } = event.nativeEvent.contentOffset;
            if (Math.abs(x - Math.round(x / width) * width) < 1) settle(event);
          }}
          onMomentumScrollEnd={settle}
          style={{ flex: 1 }}
        >
          {pages.map((content, index) => (
            <View key={index} accessibilityElementsHidden={index !== page} importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}
              pointerEvents={index === page ? 'auto' : 'none'} style={{ width }}>
              {content}
            </View>
          ))}
        </Animated.ScrollView>
      </BelowScreenContext>
      {/* 主ボタンは、ほかの画面と同じ位置に出す。 */}
      <View onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
        style={{ paddingHorizontal: theme.space.edge, paddingTop: theme.space.md, paddingBottom: theme.space.md + theme.size.touch }}>
        <Button label={last ? 'はじめる' : '次へ'} onPress={() => { if (last) void leave(); else go(page + 1); }} />
      </View>
    </SafeAreaView>
  );
}

// ページの点。いまのページの点だけが大きく濃く、送ると指に付いて変わる。
function PageDots({ page, offset, width }: { page: number; offset: Animated.Value; width: number }) {
  const { colors, radius, guide: { dot, dotCurrent, dotGap } } = useTheme();
  const step = dot + dotGap;
  const grown = dotCurrent - dot;
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`${PAGES} ページ中 ${page + 1} ページ目`}
      style={{ width: (PAGES - 1) * step + dotCurrent, height: dotCurrent }}>
      {Array.from({ length: PAGES }, (_, index) => {
        // 送りが、前のページ・このページ・次のページにあるときの値。いまの点より後ろの点は、ふくらんだ分だけ右にずれる。
        const follow = (before: number, here: number, after: number) => offset.interpolate({
          inputRange: [(index - 1) * width, index * width, (index + 1) * width], outputRange: [before, here, after], extrapolate: 'clamp',
        });
        const small = dot / dotCurrent;
        return (
          <Animated.View key={index} style={{
            position: 'absolute', left: index * step, width: dotCurrent, height: dotCurrent, borderRadius: radius.full, overflow: 'hidden', backgroundColor: colors.faint,
            transform: [{ translateX: follow(grown / 2, 0, -grown / 2) }, { scale: follow(small, 1, small) }],
          }}>
            <Animated.View style={{ flex: 1, backgroundColor: colors.text, opacity: follow(0, 1, 0) }} />
          </Animated.View>
        );
      })}
    </View>
  );
}
