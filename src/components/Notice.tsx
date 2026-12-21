import { View } from 'react-native';
import { useTheme, type IconName } from '../theme';
import { AppText } from './AppText';
import { Button, type ButtonProps } from './Button';
import { Icon } from './Icon';

type NoticeAction = Pick<ButtonProps, 'label' | 'onPress' | 'disabled' | 'accessibilityLabel' | 'icon'>;

// 空の画面。残りの高さの中央に、何の画面かを示す大きなアイコンと、次の操作のボタンだけを置く。
export function EmptyState({ icon, action }: { icon: IconName; action: NoticeAction }) {
  const theme = useTheme();
  return (
    <View style={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: theme.space.xxl, gap: theme.space.xl }}>
      <Icon name={icon} tone="accent" size="large" />
      <Button {...action} size="large" style={{ alignSelf: 'stretch' }} />
    </View>
  );
}

type BadgeProps = { label: string; tone: 'accent' | 'warning'; hideLabel?: boolean };

// 状態の印。面で囲まず、色の点と小さな文字で示す。hideLabel では点だけを出し、言葉は読み上げに残す。
export function Badge({ label, tone, hideLabel = false }: BadgeProps) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 1, gap: theme.space.xs, minHeight: theme.typography.overline.lineHeight }}
    >
      <View style={{ width: theme.size.tasteDot, height: theme.size.tasteDot, borderRadius: theme.radius.full, backgroundColor: theme.colors[tone] }} />
      {!hideLabel && <AppText variant="overline" tone={tone}>{label}</AppText>}
    </View>
  );
}
