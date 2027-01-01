// 1 人への 1 つの招待と、その人の回答を持つ Durable Object。招待の id ごとに 1 つある。
import { DurableObject } from 'cloudflare:workers';

export type Taste = { strength: number; bias: number };

type Answer = {
  taste: Taste;
  notes: string;
  answeredAt: number;
};

// 鍵はハッシュだけを持つ。answer は、まだ書かれていなければ null。
type Stored = {
  keyHash: string;
  expiresAt: number;
  answer: Answer | null;
};

// 保存領域の中で、招待を置く名前。
const STORED = 'personal-invite';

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
    // 期限のアラームがない中身を残さないよう、まとめて書く。
    await this.ctx.storage.transaction(async () => {
      this.#save({ keyHash, expiresAt, answer: null });
      await this.ctx.storage.setAlarm(expiresAt);
    });
  }

  isOpen(): boolean {
    return this.#load() !== null;
  }

  // 鍵が合わないときは、招待がないときと同じ null を返す。
  read(keyHash: string): { answer: Answer | null } | null {
    const stored = this.#load();
    return stored && constantTimeEqual(keyHash, stored.keyHash) ? { answer: stored.answer } : null;
  }

  // 書き直しは上書き。招待がないか期限が過ぎていれば、書かずに false を返す。
  write(taste: Taste, notes: string): boolean {
    const stored = this.#load();
    if (!stored) return false;
    // アプリは answeredAt が前より新しい回答だけを取り込むので、同じ時刻に書かれても、時計が戻っても、必ず進める。
    const answeredAt = Math.max(Date.now(), (stored.answer?.answeredAt ?? 0) + 1);
    this.#save({ ...stored, answer: { taste, notes, answeredAt } });
    return true;
  }

  // 取り消し。中身と期限のアラームをすぐに消す。鍵が合わないか、招待がなければ、消さずに false を返す。
  async cancel(keyHash: string): Promise<boolean> {
    if (this.read(keyHash) === null) return false;
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
    return true;
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  #load(): Stored | null {
    const stored = this.ctx.storage.kv.get<Stored>(STORED);
    return stored && Date.now() < stored.expiresAt ? stored : null;
  }

  #save(stored: Stored): void {
    this.ctx.storage.kv.put(STORED, stored);
  }
}
