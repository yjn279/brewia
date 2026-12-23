import { useState, type ReactNode } from 'react';
import { Alert, Animated, Modal, Share, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, CellGroup, Fade, IconButton, QrCode, Screen, ScreenTitle, TextField } from '@/components';
import { useLoop } from '@/components/Fade';
import { personLabel, personOf, sameNameIssue, SELF_ID } from '@/domain/people';
import type { Bean, Invite } from '@/domain/types';
import { useTheme } from '@/theme';
import { inviteUrl, SITE_URL } from './invite';
import type { Tasting } from './Tasting';

type InviteSheetProps = { tasting: Tasting; bean: Bean | null; onClose: () => void };

// 飲んだ人を足す面。上に、味わいを書けるページへの招待の QR コード、下に、新しい名前の欄と、これまで一緒に飲んだ人を並べる。
// 名前を決めるか、これまでの人を押すと、その人が加わって閉じる。招待は主ボタンで作り、できていればそのまま QR コードを出す。
export function InviteSheet({ open, ...props }: InviteSheetProps & { open: boolean }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={props.onClose}>
        <InviteBody {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function InviteBody({ tasting, bean, onClose }: InviteSheetProps) {
  const theme = useTheme();
  const { draft, people, addPerson, busy, invite, inviting, createInvite } = tasting;
  const [name, setName] = useState('');
  const isPresent = (id: number) => draft.tastes.some(({ personId }) => personId === id);
  const issue = sameNameIssue(people.filter(({ id }) => isPresent(id)), name.trim());
  const url = (issued: Invite) => inviteUrl(issued, personOf(people, SELF_ID).name, bean?.name ?? '');

  async function add(chosen: string) {
    if (chosen.trim() !== '' && await addPerson(chosen.trim())) onClose();
  }

  async function share(issued: Invite) {
    try {
      await Share.share({ url: url(issued) });
    } catch (cause) {
      console.error('共有の画面を開けませんでした。', cause);
      Alert.alert('共有の画面を開けませんでした', 'もう一度押してください。', [{ text: '閉じる' }]);
    }
  }

  return (
    <Screen footer={invite
      ? <Button label="リンクを送る" icon="share" onPress={() => { void share(invite); }} />
      : <Button label="招待する" busy={inviting} onPress={() => { void createInvite(); }} />}>
      <ScreenTitle action={<IconButton icon="close" label="閉じる" onPress={onClose} />} />
      <View style={{ alignSelf: 'center', width: theme.qr.side, height: theme.qr.side }}>
        <Fade>{!invite && <Pulse running={inviting}><QrCode value={SITE_URL} sample /></Pulse>}</Fade>
        <Fade style={StyleSheet.absoluteFill}>{invite && <QrCode value={url(invite)} label="招待の QR コード" />}</Fade>
      </View>
      <View style={{ marginTop: theme.space.xl, gap: theme.space.md }}>
        <CellGroup>
          <TextField label="新しい名前" value={name} onChangeText={setName} returnKeyType="done" editable={!busy} error={issue ?? undefined}
            onSubmitEditing={() => { if (issue === null) void add(name); }}
            action={name.trim() !== '' && <IconButton icon="increase" label="追加" tone="text" busy={busy} disabled={issue !== null} onPress={() => { void add(name); }} />} />
        </CellGroup>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: theme.space.sm }}>
          {people.filter(({ id }) => !isPresent(id)).map((person) => (
            <Button key={person.id} size="small" tone="surface" label={personLabel(person)} busy={busy} onPress={() => { void add(personLabel(person)); }} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

// 招待を作っている間、中身が薄くなっては戻る。
function Pulse({ running, children }: { running: boolean; children: ReactNode }) {
  const { motion, opacity } = useTheme();
  const loop = useLoop(2 * motion.pulse, running);
  return (
    <Animated.View style={{ opacity: loop ? loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [opacity.resting, motion.pulseLow, opacity.resting] }) : opacity.resting }}>
      {children}
    </Animated.View>
  );
}
