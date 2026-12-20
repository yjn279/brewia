import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export type ScreenProps = {
  children: ReactNode;
  footer?: ReactNode;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
};

// 本文はスクロールし、footer は画面の下に固定する。本文は footer の上で終わるので、隠れずに最後まで読める。
// ナビゲーションが安全領域を確保する辺は edges から外す。
export function Screen({ children, footer, edges = ['top', 'right', 'bottom', 'left'], contentStyle }: ScreenProps) {
  const theme = useTheme();
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[{ flexGrow: 1, paddingHorizontal: theme.space.xl, paddingTop: theme.space.lg, paddingBottom: theme.space.xxl, gap: theme.space.xl }, contentStyle]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
        >
          {children}
        </ScrollView>
        {footer && (
          <View style={{ paddingHorizontal: theme.space.xl, paddingVertical: theme.space.md, gap: theme.space.md, backgroundColor: theme.colors.background }}>{footer}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
