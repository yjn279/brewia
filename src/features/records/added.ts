// 記録の一覧の「追加」で足したばかりで、まだ記録の画面が開いていない抽出の番号。
// 画面の URL はアプリの外からのリンクでも作れるので、足したばかりかどうかは URL に書かず、アプリの中だけで持つ。
let added: number | null = null;

export const markAdded = (id: number) => { added = id; };
export const isAdded = (id: number) => added === id;
/** 記録の画面が開いたら忘れ、同じ記録を次に開いたときは、ふだんの記録として扱う。 */
export const forgetAdded = () => { added = null; };
