import { Alert, Keyboard } from 'react-native';
import { usePreventRemove } from 'expo-router';
import { useTheme } from '../theme';

// 書きかけの変更を捨てて戻るかを確かめる。「破棄して戻る」で discard を行い、「続ける」なら画面と書きかけを残す。
export function confirmDiscard(scheme: 'light' | 'dark', discard: () => void) {
  Keyboard.dismiss();
  Alert.alert('変更を破棄しますか？', undefined, [
    { text: '続ける', style: 'cancel' },
    { text: '破棄して戻る', style: 'destructive', onPress: discard },
  ], { userInterfaceStyle: scheme });
}

// 書きかけの変更があるあいだ、画面の戻る操作（戻るの山形、右へのスワイプ）を止めて確かめ、「破棄して戻る」で止めた操作をそのまま続ける。
// 返す関数は、保存や削除を終えて確認なしで戻るときに、戻る直前に呼ぶ。
export function useConfirmDiscard(changed: boolean): () => void {
  const { scheme } = useTheme();
  return usePreventRemove(changed, ({ repeat }) => confirmDiscard(scheme, repeat));
}
