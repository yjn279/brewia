import { useState } from 'react';
import { ActionSheetIOS, Keyboard, Linking, View } from 'react-native';
import { Icon, IconButton, Spinner } from '@/components';
import { Glass } from '@/components/Glass';
import { failed, inform } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { finishTip } from '@/components/tips';
import { roastOf } from '@/domain/choices';
import { useTheme } from '@/theme';
import type { useBeanForm } from './BeanForm';
import { hasCamera, mayUseCamera, readPhoto, takePhoto, type PhotoSource } from './photo';

// カメラのない端末（古い iOS のシミュレータなど）では、写真の中から選ぶだけにする。
const sources: { from: PhotoSource; label: string }[] = [...(hasCamera ? [{ from: 'camera', label: 'カメラで撮る' } as const] : []), { from: 'library', label: '写真から選ぶ' }];

// 袋か豆の写真を、撮るか選んで読み取り、豆の書きかけの欄を埋めるボタン。上端の行の右に置く。読み取っているあいだは、同じ丸い面の中で印が回る。
export function PhotoButton({ form }: { form: ReturnType<typeof useBeanForm> }) {
  const theme = useTheme();
  const [reading, setReading] = useState(false);

  function choose() {
    Keyboard.dismiss();
    finishTip('photo');
    ActionSheetIOS.showActionSheetWithOptions(
      { title: '袋か豆の写真から、豆の情報を読み取ります', options: [...sources.map(({ label }) => label), 'キャンセル'], cancelButtonIndex: sources.length, userInterfaceStyle: theme.scheme },
      (index) => { if (index < sources.length) void read(sources[index].from); },
    );
  }

  async function read(from: PhotoSource) {
    // 読み終える前に、書きかけを捨てるか画面を離れたら、結果は捨てる。
    const { session } = form;
    const started = session.current;
    try {
      if (from === 'camera' && !await mayUseCamera()) {
        inform('カメラを使えません', 'カメラの使用が許可されていません。設定アプリで Brewia のカメラをオンにしてください。', { text: '設定を開く', onPress: () => { void Linking.openSettings(); } });
        return;
      }
      const photo = await takePhoto(from);
      if (photo === null) return;
      setReading(true);
      const found = await readPhoto(photo);
      if (session.current !== started) return;
      if (Object.keys(found.bean).length === 0) {
        inform('豆の情報を見つけられませんでした', '袋の文字か豆が大きく写るように撮ってください。');
        return;
      }
      const filled = form.fill(found.bean);
      if (filled.length === 0) {
        inform('読み取った内容を入れる欄がありません', '同じ欄に、もう内容が書かれています。入れ替えたいときは、その欄を空にしてから、もう一度読み取ってください。');
      } else if (found.estimated && found.bean.roast && filled.includes('roast')) {
        inform(`焙煎度を「${roastOf(found.bean.roast).label}」にしました`, '豆の色から見積もりました。写真の明るさによってずれることがあるので、違っていれば選び直してください。白い皿や紙にのせて撮ると、ずれが小さくなります。');
      } else {
        succeeded('写真から読み取った内容を入れました');
      }
    } catch (error) {
      if (session.current === started) failed('読み取れませんでした', 'もう一度撮るか、別の写真を選んでください。手で書くこともできます。', error);
    } finally {
      setReading(false);
    }
  }

  if (reading) {
    return (
      <View style={{ width: theme.size.touch, height: theme.size.touch }}>
        <Glass height={theme.size.touch} color={theme.colors.surface} shadow={theme.shadows.surface} disabled style={{ justifyContent: 'center' }}><Spinner tone="text"><Icon name="photo" tone="text" /></Spinner></Glass>
      </View>
    );
  }
  return <IconButton icon="photo" label="写真から読み取る" busy={form.busy} onPress={choose} />;
}
