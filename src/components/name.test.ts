import { nameLines } from './name';

describe('大きな文字での名前の行', () => {
  it('語ごとに 1 行にし、語の中では分けない', () => {
    expect(nameLines('イルガチェフェ G1')).toEqual(['イルガチェフェ', 'G1']);
    expect(nameLines('パプアニューギニア')).toEqual(['パプアニューギニア']);
  });

  it('全角の空白と続いた空白も語の区切りにする', () => {
    expect(nameLines(' ブラジル　 ショコラ ')).toEqual(['ブラジル', 'ショコラ']);
  });

  it('上限より語が多いときは、いちばん長い行が最も短くなるようにまとめる', () => {
    expect(nameLines('エチオピア イルガチェフェ G1', 2)).toEqual(['エチオピア', 'イルガチェフェ G1']);
    expect(nameLines('A B C D', 2)).toEqual(['A B', 'C D']);
    expect(nameLines('ケニア AA', 2)).toEqual(['ケニア', 'AA']);
  });

  it('上限が 1 未満なら拒否する', () => {
    expect(() => nameLines('ケニア', 0)).toThrow(RangeError);
  });
});
