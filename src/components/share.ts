import { Share } from 'react-native';
import { failed } from './dialog';

// リンクを、iPhone の共有の画面で送る。送ったかコピーしたら true。
// 共有の画面を閉じても、結果が返らないことがある（送り先の画面を途中でやめたとき）。
export async function shareLink(url: string): Promise<boolean> {
  try {
    const { action } = await Share.share({ url });
    return action === Share.sharedAction;
  } catch (cause) {
    failed('共有の画面を開けませんでした', 'もう一度押してください。', cause);
    return false;
  }
}
