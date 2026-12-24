import { requireNativeModule } from 'expo';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync, UIImagePickerPreferredAssetRepresentationMode } from 'expo-image-picker';
import { readLabel, type LabelBean, type LabelLine } from '@/logic/label';
import { estimateRoast, type Pixels } from '@/logic/roastColor';

// modules/photo-reader の、写真に写った文字と色を端末の中で読むモジュール。渡したファイルは、読むと消える。
const reader = requireNativeModule<{
  hasCamera: boolean;
  read: (photo: string, side: number) => Promise<{ lines: LabelLine[]; pixels: Pixels }>;
}>('PhotoReader');

// この端末にカメラがあるか。
export const { hasCamera } = reader;

export type PhotoSource = 'camera' | 'library';

// 色を見るために写真を縮めたときの、長い辺の画素。
const SIDE = 128;
// 豆の色を見る写真に写っていてよい、文字の行の数。これより多ければ袋の写真なので、色は見ない（クラフト紙などの茶色を豆と間違えないため）。
const FEW_LINES = 2;

// 写真を撮るか、写真の中から 1 枚選ぶ。アプリの一時ファイルになった写真の場所を返し、やめたら null。
export async function takePhoto(from: PhotoSource): Promise<string | null> {
  const result = from === 'camera' ? await launchCameraAsync()
    // 選んだ写真を変換せず、そのまま写して受け取る。
    : await launchImageLibraryAsync({ preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Current });
  return result.canceled ? null : result.assets[0].uri;
}

export async function mayUseCamera(): Promise<boolean> {
  return (await requestCameraPermissionsAsync()).granted;
}

// 写真から読めた豆の欄。estimated は、焙煎度を、袋の文字ではなく写っている豆の色から見積もったか。
export async function readPhoto(photo: string): Promise<{ bean: LabelBean; estimated: boolean }> {
  const { lines, pixels } = await reader.read(photo, SIDE);
  const label = readLabel(lines);
  const roast = label.roast === undefined && lines.length <= FEW_LINES ? estimateRoast(pixels) : null;
  return { bean: { ...label, ...(roast && { roast }) }, estimated: roast !== null };
}
