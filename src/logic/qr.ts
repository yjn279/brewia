// QR コード（JIS X 0510 / ISO/IEC 18004）を作る。8 ビットのバイトのモード、誤り訂正 L、マスク 0 だけを使う。
// 読み取る側はどのマスクでも読めるので、選び比べはしない。

/** 誤り訂正 L の、型番 1 からの、ブロックの数と、1 ブロックに付く誤り訂正の語の数。 */
const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6];
const CORRECTION = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22];
/** 誤り訂正 L とマスク 0 を示す形式の情報。 */
const FORMAT = 0x77c4;

const range = (count: number) => Array.from({ length: count }, (_, index) => index);
const bitOf = (value: number, index: number) => ((value >> index) & 1) === 1;

/** 型番の決まった形（位置を示す目、目盛り、形式と型番の情報）だけを置いた升目。データの入る升は null。grid[行][列]。 */
function frame(version: number): (boolean | null)[][] {
  const size = 17 + 4 * version;
  const grid = range(size).map(() => range(size).map((): boolean | null => null));
  const set = (x: number, y: number, dark: boolean) => { if (grid[y]?.[x] !== undefined) grid[y][x] = dark; };
  // 中心から輪ごとに濃淡の決まる四角。light は、中心からの距離がそれに当たる輪だけを明るくする。
  const rings = (x: number, y: number, reach: number, light: readonly number[]) => {
    for (const dy of range(2 * reach + 1)) for (const dx of range(2 * reach + 1)) {
      set(x + dx - reach, y + dy - reach, !light.includes(Math.max(Math.abs(dx - reach), Math.abs(dy - reach))));
    }
  };
  for (const index of range(size)) {
    set(index, 6, index % 2 === 0);
    set(6, index, index % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) rings(x, y, 4, [2, 4]);
  if (version > 1) {
    const count = Math.floor(version / 7) + 2;
    const step = Math.floor((version * 4 + count * 2 + 1) / (count * 2 - 2)) * 2;
    const centers = [6, ...range(count - 1).map((index) => size - 7 - (count - 2 - index) * step)];
    for (const y of centers) for (const x of centers) {
      const corner = (x === 6 && y === 6) || (x === 6 && y === size - 7) || (x === size - 7 && y === 6);
      if (!corner) rings(x, y, 2, [1]);
    }
  }
  for (const index of range(15)) {
    const dark = bitOf(FORMAT, index);
    if (index < 8) set(size - 1 - index, 8, dark);
    else set(8, size - 15 + index, dark);
    if (index < 8) set(8, index < 6 ? index : index + 1, dark);
    else set(index === 8 ? 7 : 14 - index, 8, dark);
  }
  set(8, size - 8, true);
  if (version >= 7) {
    const remainder = range(12).reduce((value) => (value << 1) ^ ((value >> 11) * 0x1f25), version);
    for (const index of range(18)) {
      const dark = bitOf((version << 12) | remainder, index);
      const [far, near] = [size - 11 + (index % 3), Math.floor(index / 3)];
      set(far, near, dark);
      set(near, far, dark);
    }
  }
  return grid;
}

/** GF(2^8)（x^8 + x^4 + x^3 + x^2 + 1）の積。 */
function multiply(x: number, y: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) product = (product << 1) ^ ((product >> 7) * 0x11d) ^ (((y >> bit) & 1) * x);
  return product;
}

/** リード・ソロモンの誤り訂正の語。 */
function correctionOf(data: readonly number[], length: number): number[] {
  const divisor = [...range(length - 1).map(() => 0), 1];
  let root = 1;
  for (let degree = 0; degree < length; degree += 1) {
    for (const index of range(length)) divisor[index] = multiply(divisor[index], root) ^ (divisor[index + 1] ?? 0);
    root = multiply(root, 2);
  }
  const remainder = range(length).map(() => 0);
  for (const value of data) {
    const factor = value ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (const index of range(length)) remainder[index] ^= multiply(divisor[index], factor);
  }
  return remainder;
}

/** text（ASCII だけ）を入れた、入る中でいちばん小さい QR コード。code[行][列] が true なら濃い升。まわりの余白は含まない。 */
export function qrCode(text: string): boolean[][] {
  const bytes = Array.from(text, (character) => character.charCodeAt(0));
  if (bytes.some((byte) => byte > 0x7f)) throw new RangeError('QR コードに入れられるのは ASCII の文字だけです。');
  for (const [index, blocks] of BLOCKS.entries()) {
    const version = index + 1;
    const grid = frame(version);
    const words = Math.floor(grid.flat().filter((cell) => cell === null).length / 8);
    const correction = CORRECTION[index];
    const capacity = words - blocks * correction;
    const lengthBits = version < 10 ? 8 : 16;
    if (4 + lengthBits + 8 * bytes.length > 8 * capacity) continue;

    const binary = (value: number, width: number) => value.toString(2).padStart(width, '0');
    const header = `0100${binary(bytes.length, lengthBits)}${bytes.map((byte) => binary(byte, 8)).join('')}0000`;
    const data = (header.slice(0, 8 * capacity).match(/.{1,8}/g) ?? []).map((word) => parseInt(word.padEnd(8, '0'), 2));
    for (const filler of range(capacity - data.length)) data.push(filler % 2 === 0 ? 0xec : 0x11);

    // データをブロックに分ける。割り切れない語は、後ろのブロックに 1 つずつ足す。
    const short = Math.floor(capacity / blocks);
    let offset = 0;
    const chunks = range(blocks).map((block) => {
      const length = short + (block >= blocks - (capacity % blocks) ? 1 : 0);
      offset += length;
      return data.slice(offset - length, offset);
    });
    const corrections = chunks.map((chunk) => correctionOf(chunk, correction));
    const interleaved = [
      ...range(short + 1).flatMap((at) => chunks.flatMap((chunk) => (at < chunk.length ? [chunk[at]] : []))),
      ...range(correction).flatMap((at) => corrections.map((chunk) => chunk[at])),
    ];

    // 右下から 2 列ずつ、上下に折り返しながら空いた升へ入れる。縦の目盛りの列は飛ばす。
    let placed = 0;
    const size = grid.length;
    for (let right = size - 1; right >= 1; right -= right === 8 ? 3 : 2) {
      const upward = ((right + 1) & 2) === 0;
      for (const down of range(size)) for (const x of [right, right - 1]) {
        const y = upward ? size - 1 - down : down;
        if (grid[y][x] !== null) continue;
        const dark = placed < 8 * words && bitOf(interleaved[placed >> 3], 7 - (placed % 8));
        placed += 1;
        grid[y][x] = dark !== ((x + y) % 2 === 0);
      }
    }
    return grid.map((row) => row.map((cell) => cell === true));
  }
  throw new RangeError('QR コードに入れる文字が長すぎます。');
}
