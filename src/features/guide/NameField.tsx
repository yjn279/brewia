import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { CellGroup, TextField } from '@/components';
import { failed } from '@/components/dialog';
import { haptic } from '@/components/haptic';
import { renamePerson } from '@/db';
import { personLabel, sameNameIssue, SELF_ID } from '@/domain/people';
import type { Person } from '@/domain/types';

// 案内の 5 ページ目の名前の欄。入力を終えたときか、画面を離れるときに保存し、すべての記録の名前が変わる。
// 空の名前（自分のほか）と、ほかの人と同じ名前は保存せず、元の名前に戻す。保存できなければ、打った文字を残して知らせる。
export function NameField({ person, others, disabled, onRenamed }: { person: Person; others: Person[]; disabled: boolean; onRenamed: () => Promise<void> }) {
  const [name, setName] = useState(person.name);
  // 保存した（保存している）名前。欄の外を押して画面を離れたときに、同じ名前を続けて保存しない。
  const saved = useRef(person.name);
  // 自分の名前を空にすると「自分」と出るので、「自分」という人がいれば空にもできない。ほかの人の空の名前は、誤りにせず元に戻す。
  const issue = person.id === SELF_ID || name.trim() !== '' ? sameNameIssue(others, personLabel({ name: name.trim() })) : null;

  async function save() {
    const next = name.trim();
    const before = saved.current;
    if (next === before || issue !== null || (next === '' && person.id !== SELF_ID)) {
      setName(before);
      return;
    }
    saved.current = next;
    try {
      await renamePerson(person.id, next);
    } catch (cause) {
      saved.current = before;
      failed('名前を保存できませんでした', 'もう一度名前を決めてください。', cause);
      return;
    }
    haptic(Haptics.selectionAsync());
    await onRenamed();
  }
  const latest = useRef(save);
  useEffect(() => { latest.current = save; });
  useFocusEffect(useCallback(() => () => { void latest.current(); }, []));

  return (
    <CellGroup>
      <TextField label="名前" value={name} onChangeText={setName} returnKeyType="done" editable={!disabled} error={issue ?? undefined} onBlur={() => { void save(); }} />
    </CellGroup>
  );
}
