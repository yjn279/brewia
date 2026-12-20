import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { AppText } from '@/components';
import { useTheme } from '@/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

// 高さを固定せず、端末の文字サイズに合わせて伸びる。
function TabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const theme = useTheme();
  return (
    <View style={{
      flexDirection: 'row', backgroundColor: theme.colors.surface,
      borderTopWidth: theme.borderWidth.regular, borderTopColor: theme.colors.divider,
      paddingTop: theme.space.sm, paddingBottom: Math.max(insets.bottom, theme.space.sm),
      paddingLeft: insets.left, paddingRight: insets.right,
    }}>
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const selected = state.index === index;
        const color = selected ? theme.colors.accent : theme.colors.textMuted;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLanguage="ja-JP"
            accessibilityLabel={options.title}
            accessibilityState={{ selected }}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!selected && !event.defaultPrevented) navigateToTab(route.key);
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={({ pressed }) => ({
              flex: 1, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center',
              paddingHorizontal: theme.space.xs, paddingVertical: theme.space.xs, gap: theme.space.xs,
              opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
            })}
          >
            <View accessible={false} accessibilityElementsHidden>
              {options.tabBarIcon?.({ focused: selected, color, size: theme.size.icon })}
            </View>
            <AppText variant="caption" tone={selected ? 'accent' : 'textMuted'} style={{ textAlign: 'center', fontWeight: selected ? theme.typography.label.fontWeight : theme.typography.caption.fontWeight }}>
              {options.title}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  const theme = useTheme();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.colors.background } }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'タイマー',
          tabBarIcon: ({ color, size }) => <SymbolView name="timer" tintColor={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="records"
        options={{
          title: '記録',
          tabBarIcon: ({ color, size }) => <SymbolView name="list.bullet" tintColor={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="beans"
        options={{
          title: '豆',
          tabBarIcon: ({ color, size }) => <SymbolView name="leaf" tintColor={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
