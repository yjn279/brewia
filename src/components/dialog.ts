import { Alert, Appearance, Keyboard, type AlertButton } from 'react-native';

function show(title: string, message: string | undefined, buttons: AlertButton[]) {
  Keyboard.dismiss();
  Alert.alert(title, message, buttons, { userInterfaceStyle: Appearance.getColorScheme() === 'dark' ? 'dark' : 'light' });
}

// 取り消しにくい操作を行う前の確認。action は行う側のボタンの語で、押すと onConfirm を呼ぶ。
export function confirm({ title, message, cancel = 'キャンセル', action, onConfirm }: {
  title: string; message?: string; cancel?: string; action: string; onConfirm: () => void;
}) {
  show(title, message, [{ text: cancel, style: 'cancel' }, { text: action, style: 'destructive', onPress: onConfirm }]);
}

// 操作の結果の知らせ。action は、閉じるほかにできること。
export function inform(title: string, message: string, action?: { text: string; onPress: () => void }) {
  show(title, message, action ? [{ text: '閉じる', style: 'cancel' }, action] : [{ text: '閉じる' }]);
}

// 操作の失敗の知らせ。cause は控えに残す。
export function failed(title: string, message: string, cause: unknown) {
  console.error(`${title}。`, cause);
  inform(title, message);
}
