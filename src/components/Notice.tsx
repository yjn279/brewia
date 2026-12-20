import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button, type ButtonProps } from './Button';

type NoticeAction = Pick<ButtonProps, 'label' | 'onPress' | 'disabled' | 'haptic' | 'accessibilityLabel'>;
export type NoticeProps = { title: string; description: string; action: NoticeAction };

// 残りの高さの中央に置く。説明は文の区切りで改行し、語の途中で折り返さない。
export function EmptyState({ title, description, action }: NoticeProps) {
  const theme = useTheme();
  return (
    <View style={{ flexGrow: 1, justifyContent: 'center', paddingVertical: theme.space.xxl, gap: theme.space.xl }}>
      <View style={{ gap: theme.space.md }}>
        <AppText variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{title}</AppText>
        <AppText tone="textMuted" style={{ textAlign: 'center' }}>{description}</AppText>
      </View>
      <Button {...action} size="large" />
    </View>
  );
}

export type BadgeProps = { label: string; tone?: 'neutral' | 'accent' | 'warning' };

export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  const theme = useTheme();
  const backgrounds = { neutral: theme.colors.surfaceMuted, accent: theme.colors.accentSurface, warning: theme.colors.warningSurface };
  const foregrounds = { neutral: 'textMuted', accent: 'accent', warning: 'warning' } as const;
  return (
    <View style={{ alignSelf: 'flex-start', flexShrink: 1, borderRadius: theme.radius.full, backgroundColor: backgrounds[tone], paddingHorizontal: theme.space.md, paddingVertical: theme.space.xs }}>
      <AppText variant="caption" tone={foregrounds[tone]}>{label}</AppText>
    </View>
  );
}
