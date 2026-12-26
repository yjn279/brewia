import { Linking, Pressable } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { failed } from './dialog';

type TextButtonProps = {
  label: string;
  onPress: () => void;
  // danger は、消す操作。
  danger?: boolean;
  // busy は処理中。見た目を変えずに、押しても受けない。
  busy?: boolean;
  accessibilityHint?: string;
};

// 左端にそろえた、面のない小さな文字のボタン。画面のいちばん軽い段に使う。
export function TextButton({ label, onPress, danger = false, busy = false, accessibilityHint }: TextButtonProps) {
  const { opacity, size } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityHint={accessibilityHint} accessibilityState={{ busy }}
      disabled={busy} onPress={onPress} style={({ pressed }) => ({ minHeight: size.touch, justifyContent: 'center', opacity: pressed ? opacity.pressed : opacity.resting })}>
      <AppText variant="overline" tone={danger ? 'danger' : 'textMuted'}>{label}</AppText>
    </Pressable>
  );
}

// 公開ページを、ブラウザで開くボタン。
export function WebLink({ title, url }: { title: string; url: string }) {
  const open = () => { Linking.openURL(url).catch((cause: unknown) => failed(`${title}を開けませんでした`, 'もう一度押してください。', cause)); };
  return <TextButton label={title} accessibilityHint="ブラウザで開きます" onPress={open} />;
}
