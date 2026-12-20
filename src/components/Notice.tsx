import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button, type ButtonProps } from './Button';

type NoticeAction = Pick<ButtonProps, 'label' | 'onPress' | 'disabled' | 'haptic' | 'accessibilityLabel'>;
export type NoticeProps = { title: string; description: string; action: NoticeAction };

export function Callout({ title, description, action }: NoticeProps) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.colors.accentSurface, borderRadius: theme.radius.lg, padding: theme.space.xl, gap: theme.space.lg }}>
      <AppText variant="heading" accessibilityRole="header">{title}</AppText>
      <AppText>{description}</AppText>
      <Button {...action} />
    </View>
  );
}

export function EmptyState({ title, description, action }: NoticeProps) {
  const theme = useTheme();
  return (
    <View style={{ paddingVertical: theme.space.xxxl, gap: theme.space.lg }}>
      <AppText variant="heading" accessibilityRole="header">{title}</AppText>
      <AppText tone="textMuted">{description}</AppText>
      <Button {...action} />
    </View>
  );
}

export type BadgeProps = { label: string; tone?: 'neutral' | 'accent' | 'warning' };

export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  const theme = useTheme();
  const backgrounds = { neutral: theme.colors.surfaceMuted, accent: theme.colors.accentSurface, warning: theme.colors.warningSurface };
  const foregrounds = { neutral: 'textMuted', accent: 'accent', warning: 'warning' } as const;
  return (
    <View style={{ alignSelf: 'flex-start', flexShrink: 1, borderRadius: theme.radius.sm, backgroundColor: backgrounds[tone], paddingHorizontal: theme.space.sm, paddingVertical: theme.space.xs }}>
      <AppText variant="caption" tone={foregrounds[tone]}>{label}</AppText>
    </View>
  );
}
