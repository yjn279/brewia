import { TabPager } from '@/components/TabPager';

// 下のタブは左から タイマー・記録・メニュー。アイコンだけで示し、名前は読み上げに残す。起動直後はタイマー。
export default function TabLayout() {
  return (
    <TabPager>
      <TabPager.Screen name="(timer)" options={{ title: 'タイマー', icon: 'timer' }} />
      <TabPager.Screen name="records" options={{ title: '記録', icon: 'records' }} />
      <TabPager.Screen name="menu" options={{ title: 'メニュー', icon: 'menu' }} />
    </TabPager>
  );
}
