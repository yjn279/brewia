import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppText, CellGroup, TasteHistory, TextField } from '@/components';
import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { useHoldImport } from '@/components/imports';
import { renamePerson } from '@/db';
import { nameToSave, personLabel, personOf, sameNameIssue, SELF_ID } from '@/domain/people';
import type { Person } from '@/domain/types';
import { useTheme } from '@/theme';

// マイページと、ゲストの画面に共通の、名前の欄。
// 名前は、キーボードを閉じると保存する。ほかのタブや画面へ移っても閉じる。保存できない名前なら、元の名前に戻す。reload は、保存したあとの読み直し。
export function PersonName({ id, people, disabled = false, reload }: { id: number; people: readonly Person[]; disabled?: boolean; reload: () => Promise<void> }) {
  const person = personOf(people, id);
  const others = people.filter((other) => other.id !== id);
  const self = id === SELF_ID;
  // 打った名前。保存している間と、保存に失敗したあとも残す。null なら、保存してある名前を出す。
  const [typed, setTyped] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const shown = typed ?? person.name;
  // 空の自分の名前は「自分」と出るので、「自分」という人がいれば空にもできない。ほかの人の空の名前は、誤りではなく未入力。
  const issue = !self && shown.trim() === '' ? null : sameNameIssue(others, personLabel({ name: shown.trim() }));

  const finish = useEffectEvent(async () => {
    if (typed === null) return;
    const name = nameToSave(typed, person, others);
    if (name !== null) {
      try {
        await renamePerson(id, name);
      } catch (cause) {
        failed('名前を保存できませんでした', '名前の欄をもう一度タップして、キーボードを閉じると保存します。', cause);
        return;
      }
      succeeded('保存しました');
      await reload();
    }
    // 保存している間に続きを打っていたら、そのまま残す。
    setTyped((current) => (current === typed ? null : current));
  });
  // 打っている途中で欄ごと消えると onBlur は届かないので、後始末で受ける。
  useEffect(() => (typing ? () => { void finish(); } : undefined), [typing]);
  useHoldImport(typing);
  useFocusEffect(useCallback(() => () => Keyboard.dismiss(), []));

  return (
    <TextField label={self ? '自分の名前' : '名前'} value={shown} onChangeText={setTyped} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
      returnKeyType="done" required={!self} editable={!disabled} error={issue ?? undefined} />
  );
}

// マイページと、ゲストの画面に共通の、これまでの味わい。1 度も選んでいなければ出さない。
export function PersonTastes({ counts }: Pick<Person, 'counts'>) {
  const { space } = useTheme();
  if (counts.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="field" tone="textMuted" accessibilityElementsHidden style={{ paddingLeft: space.face }}>これまでの味わい</AppText>
      <CellGroup pad={space.none}>
        <View style={{ paddingTop: space.md, paddingBottom: space.lg }}>
          <TasteHistory counts={counts} />
        </View>
      </CellGroup>
    </View>
  );
}
