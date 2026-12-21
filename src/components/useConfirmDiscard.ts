import { Alert, Keyboard } from 'react-native';
import { usePreventRemove } from 'expo-router';
import { useTheme } from '../theme';

// 書きかけの変更があるあいだ、戻る操作（戻るの山形、右へのスワイプ）を止めて「変更を破棄しますか？」を出す。
// 「破棄して戻る」で止めた戻る操作をそのまま続け、「続ける」なら画面と書きかけを残す。
// 返す関数は、保存や削除を終えて確認なしで戻るときに、戻る直前に呼ぶ。
export function useConfirmDiscard(changed: boolean): () => void {
  const theme = useTheme();
  return usePreventRemove(changed, ({ repeat }) => {
    Keyboard.dismiss();
    Alert.alert('変更を破棄しますか？', undefined, [
      { text: '続ける', style: 'cancel' },
      { text: '破棄して戻る', style: 'destructive', onPress: repeat },
    ], { userInterfaceStyle: theme.scheme });
  });
}
