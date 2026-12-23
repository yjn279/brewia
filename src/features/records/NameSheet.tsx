import { useRef, useState } from 'react';
import { Modal, View, type HostInstance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, CellGroup, IconButton, ListRow, Screen, ScreenTitle, TextField } from '@/components';
import type { InputIssue } from '@/domain/types';
import { useTheme } from '@/theme';

// 飲んだ人の名前を決める面。ゲストを足すときと、自分の名前を変えるときに使う。
// 名前を入れて決めるボタンか、過去に使った名前（最近使った順）を押すと、その名前で閉じる。
// issueOf が誤りを返す名前は、過去の名前に出さず、入れても決められない。閉じるのは上端の閉じるボタンか下へのスワイプ。
// 決めるボタンは名前の欄のすぐ下に置き、入力中は欄とボタンを合わせてキーボードの上に見せる。
export function NameSheet({ open, initialName, pastNames, submitLabel, issueOf, onSubmit, onClose }: {
  open: boolean; initialName: string; pastNames: readonly string[]; submitLabel: string;
  issueOf: (name: string) => InputIssue | null; onSubmit: (name: string) => void; onClose: () => void;
}) {
  const theme = useTheme();
  const entry = useRef<HostInstance>(null);
  const [name, setName] = useState(initialName);
  // 開くたびに、欄を initialName から始める。
  const [shown, setShown] = useState(open);
  if (shown !== open) {
    setShown(open);
    if (open) setName(initialName);
  }
  const issue = issueOf(name);
  const candidates = pastNames.filter((past) => issueOf(past) === null);
  const submit = (value: string) => {
    if (issueOf(value) !== null) return;
    onSubmit(value.trim());
  };
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Screen>
          <ScreenTitle action={<IconButton icon="close" label="閉じる" onPress={onClose} />} />
          <View ref={entry} style={{ gap: theme.space.lg }}>
            <CellGroup>
              <TextField
                label="名前"
                value={name}
                onChangeText={setName}
                returnKeyType="done"
                onSubmitEditing={() => submit(name)}
                error={name.trim() !== '' ? issue ?? undefined : undefined}
                revealRange={entry}
              />
            </CellGroup>
            <Button label={submitLabel} disabled={issue !== null} onPress={() => submit(name)} />
          </View>
          {candidates.length > 0 && (
            <View style={{ marginTop: theme.space.lg }}>
              {candidates.map((past) => <ListRow key={past} title={past} onPress={() => submit(past)} />)}
            </View>
          )}
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}
