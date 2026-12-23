import type { Brew, InputIssue, Person, Taste } from './types';

/** 自分の id。表を作るときに最初の 1 人として入れ、消せない。 */
export const SELF_ID = 1;

/** 画面に出す名前。自分は、名前を決めていなければ「自分」。 */
export const personLabel = (person: Pick<Person, 'name'>) => person.name || '自分';

export function personOf(people: readonly Person[], id: number): Person {
  const person = people.find((candidate) => candidate.id === id);
  if (!person) throw new Error('人が見つかりません。');
  return person;
}

/** その抽出でその人が選んだ味わい。未記録は null。 */
export const tasteOf = (brew: Pick<Brew, 'tastes'>, personId: number): Taste | null =>
  brew.tastes.find((candidate) => candidate.personId === personId)?.taste ?? null;

/** others の中に、画面に出る名前が同じ人がいれば、その誤り。 */
export function sameNameIssue(others: readonly Person[], name: string): InputIssue | null {
  const trimmed = name.trim();
  if (!others.some((person) => personLabel(person) === trimmed)) return null;
  return { text: '同じ名前', spoken: `「${trimmed}」はすでにいます。` };
}
