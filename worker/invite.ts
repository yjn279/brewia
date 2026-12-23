// 1 つの招待と、届いた回答をまとめて持つ Durable Object。招待の id ごとに 1 つある。
// 読んでから書き終えるまで途中で待たないので、同時に届いた回答も 1 つずつ順に入る。
import { DurableObject } from 'cloudflare:workers';

export type Taste = { strength: number; bias: number };

export type Answer = {
  id: string;
  name: string;
  taste: Taste;
  notes: string;
  answeredAt: number;
};

// 鍵はハッシュだけを持つ。answers は書かれた順で、書き直した回答は最後に移る。
type Stored = {
  keyHash: string;
  expiresAt: number;
  answers: Answer[];
};

const MAX_ANSWERS = 20;

// 一致する文字の数で時間が変わらないよう、長い方の長さまで途中で抜けずに比べる。
export function constantTimeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export class Invite extends DurableObject {
  async create(keyHash: string, expiresAt: number): Promise<void> {
    this.#save({ keyHash, expiresAt, answers: [] });
    await this.ctx.storage.setAlarm(expiresAt);
  }

  isOpen(): boolean {
    return this.#load() !== null;
  }

  // 鍵が合わないときは、招待がないときと同じ null を返す。
  read(keyHash: string): { expiresAt: number; answers: Answer[] } | null {
    const stored = this.#load();
    if (!stored || !constantTimeEqual(keyHash, stored.keyHash)) return null;
    return { expiresAt: stored.expiresAt, answers: stored.answers };
  }

  write(answer: Omit<Answer, 'answeredAt'>): 'written' | 'gone' | 'full' {
    const stored = this.#load();
    if (!stored) return 'gone';
    const others = stored.answers.filter(({ id }) => id !== answer.id);
    if (others.length >= MAX_ANSWERS) return 'full';
    // アプリは answeredAt が前より新しい回答だけを取り込むので、同じ時刻に書かれても、時計が戻っても、必ず進める。
    const answeredAt = Math.max(Date.now(), (stored.answers.at(-1)?.answeredAt ?? 0) + 1);
    this.#save({ ...stored, answers: [...others, { ...answer, answeredAt }] });
    return 'written';
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  #load(): Stored | null {
    const stored = this.ctx.storage.kv.get<Stored>('invite');
    return stored && Date.now() < stored.expiresAt ? stored : null;
  }

  #save(stored: Stored): void {
    this.ctx.storage.kv.put('invite', stored);
  }
}
