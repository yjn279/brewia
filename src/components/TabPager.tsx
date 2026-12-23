import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBaseTabProps, createStandardRouterNavigator, TabRouter, useFocusEffect, useNavigation, type NavigatorContentProps, type TabNavigationState, type TabRouterOptions } from 'expo-router';
import { useTheme, type IconName } from '../theme';
import { Icon } from './Icon';
import { BelowScreenContext } from './Screen';

type TabOptions = { title: string; icon: IconName };

const HoldContext = createContext<((held: boolean) => void) | null>(null);

// held のあいだ、左右のスワイプでページが変わらない。下のタブを押せば移れる。
export function useHoldPage(held: boolean) {
  const setHeld = useContext(HoldContext);
  if (!setHeld) throw new Error('ページを止める部品はタブのページの中に置いてください。');
  useEffect(() => {
    setHeld(held);
    return () => setHeld(false);
  }, [held, setHeld]);
}

// ページが表示されるたびと、表示中にアプリが前面に戻るたびに load を呼ぶ。
// 表示していないページも、描かれたときと、押し込んだ画面（記録の画面、豆の登録・編集）からタブに戻ったときに読み、スワイプで隣に見えるページに古い中身を出さない。
// load が返す関数は、次の読み直しの前と、ページが隠れたときに呼ばれる。
export function usePageLoad(load: () => (() => void) | void) {
  const navigation = useNavigation();
  const [hidden] = useState(() => !navigation.isFocused());
  useEffect(() => (hidden ? load() : undefined), [hidden, load]);
  useEffect(() => {
    const tabs = navigation.getParent();
    if (!tabs) throw new Error('usePageLoad はタブのページの中で使ってください。');
    let cancel: (() => void) | void;
    const unsubscribe = tabs.addListener('focus', () => {
      if (navigation.isFocused()) return;
      cancel?.();
      cancel = load();
    });
    return () => {
      unsubscribe();
      cancel?.();
    };
  }, [navigation, load]);
  useFocusEffect(useCallback(() => {
    let cancel = load();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      cancel?.();
      cancel = load();
    });
    return () => {
      subscription.remove();
      cancel?.();
    };
  }, [load]));
}

type PagerEvents = Record<string, never>;
type PagerCreateProps = ReturnType<typeof createBaseTabProps>;
type PagerProps = NavigatorContentProps<TabOptions, PagerEvents, object, PagerCreateProps>;

// タブのページを横に並べ、指に付いて動き、ページで止まる。下のタブを押すとページが横に送られる。
// ページは宣言の順に並べ、表示中のページはフォーカスのあるルートの 1 つ。スワイプは止まったページへ、タブは押した時点で移す。
// 3 つのページは最初から描き、スワイプの途中で隣のページが見えるようにする。表示していないページは、読み上げと指の操作から外す。
function TabPagerContent({ state, descriptors, actions, routeNames, preload }: PagerProps) {
  const pages = routeNames.map((name) => {
    const route = state.routes.find((candidate) => candidate.name === name);
    if (!route) throw new Error(`タブ「${name}」のページがありません。`);
    return route;
  });
  const focused = pages.findIndex((route) => route.key === state.routes[state.index].key);
  // まだ開いていないタブは、名前をキーにした仮のルートで描かれる。最初に読み込んで本物のルートにする。
  useEffect(() => {
    for (const route of pages) if (route.key === route.name) preload(route.name);
  });
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const dragging = useRef(false);
  const [held, setHeld] = useState(false);
  // 下のタブの帯の高さ。ページの画面は帯の上で終わるので、キーボードが重なる高さを求めるのに渡す。
  const [tabBarHeight, setTabBarHeight] = useState(0);
  // スワイプの途中は、下のタブの選択中の印を、半分を越えたページに置く。
  // 止まって別のページへ移るときは、フォーカスが移るまでその印のままにし、元のページに一瞬戻らないようにする。フォーカスが移ったら捨てる。
  const [draggedPage, setDraggedPage] = useState<number | null>(null);
  const [seenFocused, setSeenFocused] = useState(focused);
  if (seenFocused !== focused) {
    setSeenFocused(focused);
    setDraggedPage(null);
  }
  const shown = draggedPage ?? focused;
  const [initialOffset] = useState(() => ({ x: focused * width, y: 0 }));

  useEffect(() => {
    scroll.current?.scrollTo({ x: focused * width, y: 0, animated: true });
  }, [focused, width]);

  const pageAt = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const page = Math.round(event.nativeEvent.contentOffset.x / width);
    return Math.min(Math.max(page, 0), pages.length - 1);
  };
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!dragging.current) return;
    dragging.current = false;
    const page = pageAt(event);
    const route = pages[page];
    if (route.key === pages[focused].key) { setDraggedPage(null); return; }
    setDraggedPage(page);
    actions.navigate(route.name, route.params);
  };

  return (
    <HoldContext value={setHeld}>
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <ScrollView
          ref={scroll}
          horizontal
          pagingEnabled
          directionalLockEnabled
          scrollEnabled={!held}
          // ページの中から開いた面（名前の面）も、指の受け取りではこのスクロールの子になる。
          // 入力中に面のボタンを押したとき、ここがキーボードを閉じるためだけに押下を取らないよう、押せる部品に渡す。
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentOffset={initialOffset}
          scrollsToTop={false}
          scrollEventThrottle={16}
          onScrollBeginDrag={() => { dragging.current = true; }}
          onScroll={(event) => { if (dragging.current) setDraggedPage(pageAt(event)); }}
          onScrollEndDrag={(event) => {
            // 指を離したときにページにそろっていれば、減速が起きないので、ここで止まったとみなす。
            const x = event.nativeEvent.contentOffset.x;
            if (Math.abs(x - Math.round(x / width) * width) < 1) settle(event);
          }}
          onMomentumScrollEnd={settle}
          style={{ flex: 1 }}
        >
          {pages.map((route, index) => {
            const current = index === focused;
            return (
              <View
                key={route.key}
                accessibilityElementsHidden={!current}
                importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}
                pointerEvents={current ? 'auto' : 'none'}
                style={{ width }}
              >
                <BelowScreenContext value={tabBarHeight}>{descriptors[route.key].render()}</BelowScreenContext>
              </View>
            );
          })}
        </ScrollView>
        <View onLayout={(event) => setTabBarHeight(event.nativeEvent.layout.height)} style={{
          flexDirection: 'row', backgroundColor: theme.colors.background,
          borderTopWidth: theme.borderWidth.regular, borderTopColor: theme.colors.divider,
          paddingTop: theme.space.sm, paddingBottom: Math.max(insets.bottom, theme.space.sm),
          paddingLeft: insets.left, paddingRight: insets.right,
        }}>
          {pages.map((route, index) => {
            const { title, icon } = descriptors[route.key].options;
            const marked = shown === index;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityLanguage="ja-JP"
                accessibilityLabel={title}
                accessibilityState={{ selected: index === focused }}
                onPress={() => {
                  dragging.current = false;
                  setDraggedPage(null);
                  if (index !== focused) actions.navigate(route.name, route.params);
                }}
                // 押した時点で選択中の印が移るので、押している間に薄くしない（移った印が薄く見えないように）。
                style={{
                  flex: 1, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center',
                  paddingHorizontal: theme.space.xs, paddingVertical: theme.space.xs,
                }}
              >
                <Icon name={icon} tone={marked ? 'accent' : 'textMuted'} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </HoldContext>
  );
}

export const TabPager = createStandardRouterNavigator<TabOptions, TabNavigationState<Record<string, object | undefined>>, PagerEvents, object, TabRouterOptions, PagerCreateProps>(TabPagerContent, TabRouter, {
  // まだ開いていないタブにも、名前をキーにした仮のルートと、その中身を用意する。ページは最初から 3 つとも並ぶ。
  processDescriptors: (descriptors, state, describe) => {
    const missing = state.routeNames.filter((name) => !state.routes.some((route) => route.name === name));
    if (missing.length === 0) return descriptors;
    return { ...descriptors, ...Object.fromEntries(missing.map((name) => [name, describe({ key: undefined, name })])) };
  },
  processState: (state, descriptors) => {
    if (state.routeNames.every((name) => state.routes.some((route) => route.name === name))) return state;
    const focusedKey = state.routes[state.index]?.key;
    const routes = state.routeNames.map((name) => {
      const route = state.routes.find((candidate) => candidate.name === name);
      if (route) return route;
      const descriptor = descriptors[name];
      if (!descriptor) throw new Error(`タブ「${name}」の中身がありません。`);
      return { ...descriptor.route, key: name, name };
    });
    return { ...state, index: Math.max(0, routes.findIndex((route) => route.key === focusedKey)), routes };
  },
  createProps: createBaseTabProps,
});
