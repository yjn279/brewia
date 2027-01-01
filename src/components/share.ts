import { Share } from 'react-native';
import { failed } from './dialog';

// リンクを、iPhone の共有の画面で送る。
export async function shareLink(url: string) {
  try {
    await Share.share({ url });
  } catch (cause) {
    failed('共有の画面を開けませんでした', 'もう一度押してください。', cause);
  }
}
