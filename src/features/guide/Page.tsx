import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, View, type HostInstance, type LayoutChangeEvent } from 'react-native';
import { AppText, Screen } from '@/components';
import { useTheme } from '@/theme';
import { pageGap } from './model';

type PageProps = {
  // say は、そのページで伝える 1 文。gap は 1 文と部品の間で、画面が低いときは詰める。
  say: string;
  gap: number;
  // dial は、部品にダイヤルで決める数字があること。ダイヤルが部品のすぐ下に出るように、Screen の下の帯を空ける。
  dial?: boolean;
  // current は、このページで止まっていること。読み上げを 1 文から始める。
  current: boolean;
  children: ReactNode;
};

// 案内の 1 ページ。部品は、ほかの画面と同じ Screen の中に置く。入りきらないときは、ページの中を縦に送る。
export function Page({ say, gap, dial = false, current, children }: PageProps) {
  const theme = useTheme();
  const { space, guide } = theme;
  const heading = useRef<HostInstance>(null);
  useEffect(() => {
    if (current && heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
  }, [current]);
  const [heights, setHeights] = useState({ page: 0, say: 0, part: 0 });
  const measure = (name: keyof typeof heights) => ({ nativeEvent: { layout: { height } } }: LayoutChangeEvent) =>
    setHeights((before) => (before[name] === height ? before : { ...before, [name]: height }));
  const measured = Object.values(heights).every((height) => height > 0);
  const paddingBottom = dial ? space.none : space.lg;
  // 部品の下に要る高さ。ダイヤルと、その上下の余白（Screen の下の帯の余白）。
  const below = dial ? theme.dial.height + 3 * space.md : space.none;
  const room = heights.page - space.lg - heights.say - heights.part - paddingBottom - below;
  const top = measured ? pageGap(room, gap, guide.gap.least) : gap;
  return (
    <View onLayout={measure('page')} style={{ flex: 1 }}>
      <Screen edges={[]} header={null} contentStyle={{ paddingTop: space.lg, paddingBottom }} footer={dial && <View style={{ height: measured ? Math.max(0, room - top) : 0 }} />}>
        <View ref={heading} accessible accessibilityRole="header" accessibilityLanguage="ja-JP" accessibilityLabel={say} onLayout={measure('say')} style={{ marginBottom: top }}>
          <AppText variant="figure" style={{ lineHeight: 44, fontWeight: '700' }}>{say}</AppText>
        </View>
        <View onLayout={measure('part')}>{children}</View>
      </Screen>
    </View>
  );
}
