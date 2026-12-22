import { useRef, useState } from 'react';
import { Modal, View, type HostInstance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, IconButton, ListRow, Screen, TextField } from '@/components';
import { useTheme } from '@/theme';
import { guestNameIssue, type GuestDraft } from './model';

// 飲んだ人を足す面。名前を入れて「追加」か、過去に使った名前（最近使った順）を押すと、その人が加わって閉じる。
// 同じ抽出にすでにいる名前は、過去の名前に出さず、入れても足せない。閉じるのは上端の閉じるボタンか下へのスワイプ。
// 「追加」は名前の欄のすぐ下に置き、入力中は欄と「追加」を合わせてキーボードの上に見せる。
export function GuestSheet({ open, guests, pastNames, onAdd, onClose }: {
  open: boolean; guests: readonly GuestDraft[]; pastNames: readonly string[]; onAdd: (name: string) => void; onClose: () => void;
}) {
  const theme = useTheme();
  const entry = useRef<HostInstance>(null);
  const [name, setName] = useState('');
  const issue = guestNameIssue(guests, name);
  const candidates = pastNames.filter((past) => guestNameIssue(guests, past) === null);
  const close = () => { setName(''); onClose(); };
  const add = (value: string) => {
    if (guestNameIssue(guests, value) !== null) return;
    setName('');
    onAdd(value.trim());
  };
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={close}>
        <Screen>
          <View style={{ alignItems: 'flex-end', marginRight: -theme.space.sm }}>
            <IconButton icon="close" label="閉じる" tone="textMuted" onPress={close} />
          </View>
          <View ref={entry} style={{ gap: theme.space.xl }}>
            <TextField
              label="名前"
              value={name}
              onChangeText={setName}
              returnKeyType="done"
              onSubmitEditing={() => add(name)}
              error={name.trim() !== '' ? issue ?? undefined : undefined}
              revealRange={entry}
            />
            <Button label="追加" disabled={issue !== null} onPress={() => add(name)} />
          </View>
          {candidates.length > 0 && (
            <View style={{ gap: theme.space.xs }}>
              {candidates.map((past) => <ListRow key={past} title={past} onPress={() => add(past)} />)}
            </View>
          )}
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}
