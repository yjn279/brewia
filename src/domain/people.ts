import type { Brew, InputIssue, Person, Taste } from './types';

/** 自分の id。表を作るときに最初の 1 人として入れ、消せない。 */
export const SELF_ID = 1;

/** 画面に出す名前。自分は、名前を決めていなければ「自分」。全員の中で重ならないようにするのも、この名前。 */
export const personLabel = (person: Pick<Person, 'name'>) => person.name || '自分';

export function personOf(people: readonly Person[], id: number): Person {
  const person = people.find((candidate) => candidate.id === id);
  if (!person) throw new Error('人が見つかりません。');
  return person;
}

/** その抽出でその人が選んだ味わい。未記録は null。 */
export const tasteOf = (brew: Pick<Brew, 'tastes'>, personId: number): Taste | null =>
  brew.tastes.find((candidate) => candidate.personId === personId)?.taste ?? null;

/** base か、それが使えなければ後ろに 2 からの番号を付けた名前（「ゆい 2」）のうち、最初に使えるもの。プリセットの名前にも使う。 */
export function availableName(base: string, taken: (name: string) => boolean): string {
  let name = base;
  for (let number = 2; taken(name); number += 1) name = `${base} ${number}`;
  return name;
}

/** others の中に、画面に出る名前が label と同じ人がいるか。 */
export const isNameTaken = (others: readonly Pick<Person, 'name'>[], label: string) => others.some((person) => personLabel(person) === label);

/** 画面に出る名前が label と同じ人が others にいれば、その誤り。 */
export const sameNameIssue = (others: readonly Person[], label: string): InputIssue | null =>
  isNameTaken(others, label) ? { text: '同じ名前', spoken: `「${label}」はすでにいます。` } : null;

/** 欄に打った名前 typed を閉じたときに、保存する名前。変わっていないか、保存できない名前（ほかの人と同じ名前か、自分のほかは空の名前）なら null。 */
export function nameToSave(typed: string, person: Person, others: readonly Person[]): string | null {
  const name = typed.trim();
  if (name === person.name || (name === '' && person.id !== SELF_ID)) return null;
  return sameNameIssue(others, personLabel({ name })) === null ? name : null;
}
