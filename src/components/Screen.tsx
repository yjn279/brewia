import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export type ScreenProps = {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  keyboardVerticalOffset?: number;
};

// ナビゲーションが安全領域を確保する辺は edges から外す。
// 大きい文字では、下部の操作も含めてスクロールできるようにする。
export function Screen({ children, scroll = true, footer, edges = ['top', 'right', 'bottom', 'left'], contentStyle, keyboardVerticalOffset = 0 }: ScreenProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= theme.layout.stackFontScale;
  const footerContent = footer && <View style={{ padding: largeText ? theme.space.none : theme.space.lg, gap: theme.space.md, backgroundColor: theme.colors.background }}>{footer}</View>;
  const content = [{ flexGrow: 1, padding: theme.space.xl, gap: theme.space.xl }, contentStyle];
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardVerticalOffset} style={{ flex: 1 }}>
        {scroll || largeText ? (
          <ScrollView
            contentContainerStyle={content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
          >
            {children}
            {largeText && footerContent}
          </ScrollView>
        ) : <View style={[{ flex: 1 }, content]}>{children}</View>}
        {!largeText && footerContent}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
