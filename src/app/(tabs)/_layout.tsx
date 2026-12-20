import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';

export default function TabLayout() {
  return (
    <Tabs>
      <Tabs.Screen
        name="index"
        options={{
          title: 'タイマー',
          tabBarIcon: ({ color }) => <SymbolView name="timer" tintColor={color} size={24} />,
        }}
      />
      <Tabs.Screen
        name="records"
        options={{
          title: '記録',
          tabBarIcon: ({ color }) => <SymbolView name="list.bullet" tintColor={color} size={24} />,
        }}
      />
      <Tabs.Screen
        name="beans"
        options={{
          title: '豆',
          tabBarIcon: ({ color }) => <SymbolView name="leaf" tintColor={color} size={24} />,
        }}
      />
    </Tabs>
  );
}
