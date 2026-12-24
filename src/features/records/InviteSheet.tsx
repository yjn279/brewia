import { useState, type ReactNode } from 'react';
import { Alert, Animated, Share, StyleSheet, View } from 'react-native';
import { AppText, BackBar, Button, CellGroup, Fade, IconButton, QrCode, Screen, ScreenTitle, Sheet, TextField } from '@/components';
import { useLoop } from '@/components/Fade';
import { personLabel, personOf, sameNameIssue, SELF_ID } from '@/domain/people';
import type { Bean } from '@/domain/types';
import { useTheme } from '@/theme';
import { inviteUrl, SITE_URL } from './invite';
import type { Tasting } from './Tasting';

type InviteSheetProps = { tasting: Tasting; bean: Bean | null; onClose: () => void };

// 一緒に飲んだ人を決めて、その人に味わいを書いてもらう面。
// 名前を決めるか、これまでの人を押すと、その人が飲んだ人の並びに加わって選ばれ、面はそのままで、中身がその人の招待に替わる。
export function InviteSheet({ open, onClose, ...props }: InviteSheetProps & { open: boolean }) {
  const [personId, setPersonId] = useState<number | null>(null);
  const showPeople = () => setPersonId(null);
  return (
    <Sheet open={open} onClose={onClose} onClosed={showPeople}>
      {personId === null ? <ChoosePerson {...props} onClose={onClose} onChoose={setPersonId} />
        : <PersonInvite {...props} personId={personId} onClose={onClose} onBack={showPeople} />}
    </Sheet>
  );
}

// 新しい名前の欄と、これまで一緒に飲んだ人。もうこの一杯にいる人も並べ、押すとその人の招待へ移る。
function ChoosePerson({ tasting: { people, addPerson, busy }, onClose, onChoose }: Pick<InviteSheetProps, 'tasting' | 'onClose'> & { onChoose: (personId: number) => void }) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const issue = sameNameIssue(people.filter(({ id }) => id === SELF_ID), name.trim());

  async function choose(chosen: string) {
    if (chosen.trim() === '') return;
    const id = await addPerson(chosen.trim());
    if (id !== null) onChoose(id);
  }

  return (
    <Screen>
      <ScreenTitle action={<IconButton icon="close" label="閉じる" onPress={onClose} />} />
      <View style={{ gap: theme.space.md }}>
        <CellGroup>
          <TextField label="新しい名前" value={name} onChangeText={setName} returnKeyType="done" editable={!busy} error={issue ?? undefined}
            onSubmitEditing={() => { if (issue === null) void choose(name); }}
            action={name.trim() !== '' && <IconButton icon="increase" label="追加" tone="text" busy={busy} disabled={issue !== null} onPress={() => { void choose(name); }} />} />
        </CellGroup>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: theme.space.sm }}>
          {people.filter(({ id }) => id !== SELF_ID).map((person) => (
            <Button key={person.id} size="small" tone="surface" label={personLabel(person)} busy={busy} style={{ maxWidth: '100%' }} onPress={() => { void choose(personLabel(person)); }} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

// 1 人への招待の QR コード。主ボタンで作り、できていれば同じ所にそのまま出して、主ボタンはリンクを送るボタンになる。
function PersonInvite({ tasting, bean, personId, onClose, onBack }: InviteSheetProps & { personId: number; onBack: () => void }) {
  const theme = useTheme();
  const { people, invites, inviting, createInvite } = tasting;
  const name = personLabel(personOf(people, personId));
  const invite = invites.find((candidate) => candidate.personId === personId);
  const url = invite && inviteUrl(invite, { by: personOf(people, SELF_ID).name, bean: bean?.name ?? '', to: name });

  async function share(link: string) {
    try {
      await Share.share({ url: link });
    } catch (cause) {
      console.error('共有の画面を開けませんでした。', cause);
      Alert.alert('共有の画面を開けませんでした', 'もう一度押してください。', [{ text: '閉じる' }]);
    }
  }

  return (
    <Screen footer={url
      ? <Button label="リンクを送る" icon="share" onPress={() => { void share(url); }} />
      : <Button label="招待する" busy={inviting} onPress={() => { void createInvite(personId); }} />}>
      <View style={{ marginTop: theme.space.sm }}>
        <BackBar label="飲んだ人を選び直す" busy={inviting} onBack={onBack} action={<IconButton icon="close" label="閉じる" onPress={onClose} />}>
          <AppText variant="label" accessibilityRole="header" numberOfLines={1}>{name}</AppText>
        </BackBar>
      </View>
      <View style={{ alignSelf: 'center', width: theme.qr.side, height: theme.qr.side }}>
        <Fade>{!url && <Pulse running={inviting}><QrCode value={SITE_URL} sample /></Pulse>}</Fade>
        <Fade style={StyleSheet.absoluteFill}>{url && <QrCode value={url} label={`${name}への招待の QR コード`} />}</Fade>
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
