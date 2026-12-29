import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect, useNavigation } from 'expo-router';
import { onImported } from './imports';

// 画面が前に出るたびと、前にあるままアプリが前面に戻るたびと、同期で届いた記録を取り込むたびに load を呼ぶ。
// 外からのリンクで開いた画面の下で始まったときは、後ろにあっても、描かれたときに読む。
// load が返す関数は、次の読み直しの前と、画面が前から外れたときに呼ばれる。
export function usePageLoad(load: () => (() => void) | void) {
  const navigation = useNavigation();
  const [hidden] = useState(() => !navigation.isFocused());
  useEffect(() => (hidden ? load() : undefined), [hidden, load]);
  useEffect(() => {
    let cancel: (() => void) | void;
    const unsubscribe = onImported(() => {
      cancel?.();
      cancel = load();
    });
    return () => {
      unsubscribe();
      cancel?.();
    };
  }, [load]);
  useFocusEffect(useCallback(() => {
    let cancel = load();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      cancel?.();
      cancel = load();
    });
    return () => {
      subscription.remove();
      cancel?.();
    };
  }, [load]));
}
