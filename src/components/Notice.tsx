import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button, type ButtonProps } from './Button';

type NoticeAction = Pick<ButtonProps, 'label' | 'onPress' | 'disabled' | 'accessibilityLabel'>;
type NoticeProps = { title: string; description: string; action: NoticeAction };

// 残りの高さの中央に置く。説明は文の区切りで改行し、語の途中で折り返さない。
export function EmptyState({ title, description, action }: NoticeProps) {
  const theme = useTheme();
  return (
    <View style={{ flexGrow: 1, justifyContent: 'center', paddingVertical: theme.space.xxl, gap: theme.space.xxl }}>
      <View style={{ gap: theme.space.lg }}>
        <AppText variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{title}</AppText>
        <AppText tone="textMuted" style={{ textAlign: 'center' }}>{description}</AppText>
      </View>
      <Button {...action} size="large" />
    </View>
  );
}

type BadgeProps = { label: string; tone: 'accent' | 'warning' };

// 状態の印。面で囲まず、色の点と小さな文字で示す。
export function Badge({ label, tone }: BadgeProps) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: theme.space.xs }}>
      <View accessible={false} style={{ width: theme.size.tasteDot, height: theme.size.tasteDot, borderRadius: theme.radius.full, backgroundColor: theme.colors[tone] }} />
      <AppText variant="overline" tone={tone}>{label}</AppText>
    </View>
  );
}
