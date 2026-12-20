import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Icon } from '@/components';
import { useTheme } from '@/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

// タブはアイコンだけで示し、タブの名前は読み上げに残す。
function TabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const theme = useTheme();
  return (
    <View style={{
      flexDirection: 'row', backgroundColor: theme.colors.background,
      borderTopWidth: theme.borderWidth.regular, borderTopColor: theme.colors.divider,
      paddingTop: theme.space.sm, paddingBottom: Math.max(insets.bottom, theme.space.sm),
      paddingLeft: insets.left, paddingRight: insets.right,
    }}>
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const selected = state.index === index;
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
              {options.tabBarIcon?.({ focused: selected, color: selected ? theme.colors.accent : theme.colors.textMuted, size: theme.size.icon })}
            </View>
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
          tabBarIcon: ({ focused }) => <Icon name="timer" tone={focused ? 'accent' : 'textMuted'} />,
        }}
      />
      <Tabs.Screen
        name="records"
        options={{
          title: '記録',
          tabBarIcon: ({ focused }) => <Icon name="records" tone={focused ? 'accent' : 'textMuted'} />,
        }}
      />
      <Tabs.Screen
        name="beans"
        options={{
          title: '豆',
          tabBarIcon: ({ focused }) => <Icon name="beans" tone={focused ? 'accent' : 'textMuted'} />,
        }}
      />
    </Tabs>
  );
}
