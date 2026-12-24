import { AccessibilityInfo } from 'react-native';
import * as Haptics from 'expo-haptics';

// 触覚を返す。返せなくても操作は続け、そのことだけを残す。
export function haptic(feedback: Promise<void>) {
  feedback.catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
}

// 終えた操作を、触覚と読み上げで知らせる。
export function succeeded(announcement: string) {
  haptic(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
  AccessibilityInfo.announceForAccessibility(announcement);
}
