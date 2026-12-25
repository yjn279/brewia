import type { ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Fade } from './Fade';
import { useHoldImport } from './imports';

// 下から出る面。下へのスワイプと読み上げの戻る操作では閉じずに onClose を呼び、使う側が open を下ろすと閉じる。onClosed は閉じきったとき。
// 開いているあいだは、並びや欄が指の下で変わらないように、同期で届いた記録を取り込まない。imports は、取り込みを待つ面（ログイン）。
export function Sheet({ open, onClose, onClosed, imports = false, children }: {
  open: boolean; onClose: () => void; onClosed?: () => void; imports?: boolean; children: ReactNode;
}) {
  useHoldImport(open && !imports);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onDismiss={onClosed}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>{children}</SafeAreaProvider>
    </Modal>
  );
}

// 面はそのままで、中身だけがその場で薄れて替わる 2 枚。next があるあいだ、それを children の上に重ねる。
export function SheetPages({ children, next }: { children: ReactNode; next: ReactNode }) {
  const covered = Boolean(next);
  return (
    <>
      <View accessibilityElementsHidden={covered} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} style={{ flex: 1 }}>{children}</View>
      <Fade style={StyleSheet.absoluteFill}>{next}</Fade>
    </>
  );
}
