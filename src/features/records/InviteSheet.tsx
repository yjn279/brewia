import { useState, type ReactNode } from 'react';
import { Animated, Keyboard, Share, StyleSheet, View } from 'react-native';
import { AppText, Button, CellGroup, Fade, Header, IconButton, QrCode, Screen, Sheet, SheetPages, TextField, Tip } from '@/components';
import { confirm, failed } from '@/components/dialog';
import { useLoop } from '@/components/Fade';
import { finishTip } from '@/components/tips';
import { personLabel, personOf, sameNameIssue, SELF_ID } from '@/domain/people';
import type { Bean, Invite } from '@/domain/types';
import { SITE_URL } from '@/server';
import { useTheme } from '@/theme';
import { inviteUrl } from './invite';
import type { Tasting } from './Tasting';

type InviteSheetProps = { tasting: Tasting; bean: Bean | null; onClose: () => void };

// 一緒に飲んだ人を決めて、その人に味わいを書いてもらう面。
// 名前を決めるか、これまでの人を押すと、その人が飲んだ人の並びに加わって選ばれ、面はそのままで、中身がその人の招待に替わる。期限内の招待がなければ、その場で作る。
export function InviteSheet({ open, onClose, ...props }: InviteSheetProps & { open: boolean }) {
  const { invites, createInvite } = props.tasting;
  const [personId, setPersonId] = useState<number | null>(null);
  const showPeople = () => setPersonId(null);
  const showInvite = (id: number) => {
    setPersonId(id);
    if (!invites.some((invite) => invite.personId === id)) void createInvite(id);
  };
  return (
    <Sheet open={open} onClose={onClose} onClosed={showPeople}>
      <SheetPages next={personId !== null && <PersonInvite key={personId} {...props} personId={personId} onClose={onClose} onBack={showPeople} />}>
        <ChoosePerson {...props} onClose={onClose} onChoose={showInvite} />
      </SheetPages>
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
    Keyboard.dismiss();
    const id = await addPerson(chosen.trim());
    if (id === null) return;
    finishTip('invite');
    setName('');
    onChoose(id);
  }

  return (
    <Screen header={<Header title="一緒に飲んだ人"><IconButton icon="close" label="閉じる" onPress={onClose} /></Header>}>
      <View style={{ gap: theme.space.md }}>
        <View>
          <CellGroup>
            <TextField label="新しい名前" value={name} onChangeText={setName} returnKeyType="done" editable={!busy} error={issue ?? undefined}
              onSubmitEditing={() => { if (issue === null) void choose(name); }}
              action={name.trim() !== '' && <IconButton icon="increase" label="追加" busy={busy} disabled={issue !== null} onPress={() => { void choose(name); }} />} />
          </CellGroup>
          <Tip id="invite" points="up" />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: theme.space.sm }}>
          {people.filter(({ id }) => id !== SELF_ID).map((person) => (
            <Button key={person.id} size="small" tone="surface" label={personLabel(person)} busy={busy} style={{ maxWidth: '100%' }} onPress={() => { void choose(personLabel(person)); }} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

// 1 人への招待の QR コードと、その使い方。作っている間は同じ所に見本を出し、作れなければ、使い方の代わりに理由を出して、主ボタンをやり直すボタンにする。
// できている招待は下のボタンで取り消せて、取り消すと人を決める所へ戻る。
function PersonInvite({ tasting, bean, personId, onClose, onBack }: InviteSheetProps & { personId: number; onBack: () => void }) {
  const theme = useTheme();
  const { brew, people, draft, invites, busy, createInvite, cancelInvite } = tasting;
  const name = personLabel(personOf(people, personId));
  const invite = invites.find((candidate) => candidate.personId === personId) ?? null;
  const tasted = draft.tastes.some((item) => item.personId === personId && item.taste !== null);
  const url = invite && inviteUrl(invite, { by: personOf(people, SELF_ID).name, bean, startedAt: brew.startedAt });
  const missing = invite === null && !busy;

  async function share(link: string) {
    try {
      await Share.share({ url: link });
    } catch (cause) {
      failed('共有の画面を開けませんでした', 'もう一度押してください。', cause);
    }
  }

  async function cancel(target: Invite) {
    if (await cancelInvite(target)) onBack();
  }

  const confirmCancel = (target: Invite) => confirm({
    title: `${name}への招待を取り消しますか？`,
    message: `${name}に渡したリンクでは、味わいを書けなくなります。${tasted ? 'すでに入っている味わいは残ります。' : `${name}は、この一杯を飲んだ人からも外れます。`}`,
    cancel: '招待を残す', action: '取り消す',
    onConfirm: () => { void cancel(target); },
  });

  return (
    <Screen header={<Header title={name} backLabel="飲んだ人を選び直す" busy={busy} onBack={onBack}><IconButton icon="close" label="閉じる" onPress={onClose} /></Header>}
      footer={missing
        ? <Button label="もう一度" onPress={() => { void createInvite(personId); }} />
        : <Button label="リンクを送る" icon="share" busy={busy} onPress={() => { if (url) void share(url); }} />}>
      <View style={{ alignItems: 'center', gap: theme.space.md }}>
        <View style={{ width: theme.qr.side, height: theme.qr.side }}>
          <Fade>{!url && <Pulse running={busy}><QrCode value={SITE_URL} sample /></Pulse>}</Fade>
          <Fade style={StyleSheet.absoluteFill}>{url && <QrCode value={url} label={`${name}への招待の QR コード`} />}</Fade>
        </View>
        {missing
          ? <AppText accessibilityRole="alert" style={{ textAlign: 'center' }}>招待を作れませんでした。通信の状態を確かめて、もう一度試してください。</AppText>
          : <AppText style={{ textAlign: 'center' }}>{`${name}のスマートフォンでこの QR コードを読み取ると、味わいを書くページが開きます。離れているときは、リンクを送ってください。`}</AppText>}
        <Fade>{invite && <Button label="招待を取り消す" tone="danger" size="small" busy={busy} onPress={() => confirmCancel(invite)} />}</Fade>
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
