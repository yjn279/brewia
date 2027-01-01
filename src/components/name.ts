// 名前を、大きな文字で並べる行に分ける。行は語（空白で区切った文字の並び）の間でだけ分け、語の中では分けず、1 行に 1 語を置く。
// いちばん長い行が length 文字を超えるときは null を返す（行に分けず、標準の禁則で折り返す）。
export function nameLines(name: string, length: number): string[] | null {
  const words = name.split(/\s+/).filter(Boolean);
  return words.some((word) => word.length > length) ? null : words;
}
