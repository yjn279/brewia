import type { ReactNode } from 'react';
import { Modal } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// 下から出る面。下へのスワイプと読み上げの戻る操作では閉じずに onClose を呼び、使う側が open を下ろすと閉じる。onClosed は閉じきったとき。
export function Sheet({ open, onClose, onClosed, children }: { open: boolean; onClose: () => void; onClosed?: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onDismiss={onClosed}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>{children}</SafeAreaProvider>
    </Modal>
  );
}
