import { nameLines } from './name';

describe('大きな文字での名前の行', () => {
  it('語ごとに 1 行にし、語の中では分けない', () => {
    expect(nameLines('イルガチェフェ G1', 12)).toEqual(['イルガチェフェ', 'G1']);
    expect(nameLines('パプアニューギニア', 12)).toEqual(['パプアニューギニア']);
  });

  it('全角の空白と続いた空白も語の区切りにする', () => {
    expect(nameLines(' ブラジル　 ショコラ ', 12)).toEqual(['ブラジル', 'ショコラ']);
  });

  it('上限より語が多いときは、いちばん長い行が最も短くなるようにまとめる', () => {
    expect(nameLines('エチオピア イルガチェフェ G1', 12, 2)).toEqual(['エチオピア', 'イルガチェフェ G1']);
    expect(nameLines('A B C D', 12, 2)).toEqual(['A B', 'C D']);
    expect(nameLines('ケニア AA', 12, 2)).toEqual(['ケニア', 'AA']);
  });

  it('いちばん長い行が文字数の上限を超える名前は、行に分けない', () => {
    expect(nameLines('エチオピアイルガチェフェ G1', 12)).toEqual(['エチオピアイルガチェフェ', 'G1']);
    expect(nameLines('エチオピアイルガチェフェ・G1', 12)).toBeNull();
    expect(nameLines('エチオピア イルガチェフェ G1', 9, 2)).toBeNull();
  });

  it('上限が 1 未満なら拒否する', () => {
    expect(() => nameLines('ケニア', 12, 0)).toThrow(RangeError);
  });
});
