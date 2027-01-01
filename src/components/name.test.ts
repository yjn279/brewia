import { nameLines } from './name';

describe('大きな文字での名前の行', () => {
  it('語ごとに 1 行にし、語の中では分けない', () => {
    expect(nameLines('イルガチェフェ G1', 12)).toEqual(['イルガチェフェ', 'G1']);
    expect(nameLines('パプアニューギニア', 12)).toEqual(['パプアニューギニア']);
  });

  it('全角の空白と続いた空白も語の区切りにする', () => {
    expect(nameLines(' ブラジル　 ショコラ ', 12)).toEqual(['ブラジル', 'ショコラ']);
  });

  it('いちばん長い行が文字数の上限を超える名前は、行に分けない', () => {
    expect(nameLines('エチオピアイルガチェフェ G1', 12)).toEqual(['エチオピアイルガチェフェ', 'G1']);
    expect(nameLines('エチオピアイルガチェフェ・G1', 12)).toBeNull();
  });
});
