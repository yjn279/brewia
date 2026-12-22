// 名前を、大きな文字で並べる行に分ける。行は語（空白で区切った文字の並び）の間でだけ分け、語の中では分けない。
// 1 行に 1 語を置く。limit があり語がそれより多いときは、隣り合う語を limit 行にまとめ、いちばん長い行の文字数が最も短くなる分け方を選ぶ。
// いちばん長い行が length 文字を超えるときは null を返す（行に分けず、標準の禁則で折り返す）。
export function nameLines(name: string, length: number, limit = Infinity): string[] | null {
  if (!(limit >= 1)) throw new RangeError('名前の行数の上限は 1 以上にしてください。');
  const words = name.split(/\s+/).filter(Boolean);
  const lines = words.length <= limit ? words : balance(words, Math.floor(limit));
  return lines.length > 0 && longest(lines) > length ? null : lines;
}

function balance(words: string[], lines: number): string[] {
  if (lines === 1) return [words.join(' ')];
  let best: string[] = [];
  for (let split = 1; split <= words.length - lines + 1; split += 1) {
    const candidate = [words.slice(0, split).join(' '), ...balance(words.slice(split), lines - 1)];
    if (best.length === 0 || longest(candidate) < longest(best)) best = candidate;
  }
  return best;
}

function longest(lines: string[]): number {
  return Math.max(...lines.map((line) => line.length));
}
