import { useLocalSearchParams } from 'expo-router';
import { RecipeScreen } from '@/features/presets/RecipeScreen';

// レシピのリンク（brewia://recipe#<中身>）の行き先。開いたまま別のリンクを開くと、中身も切り替えも初めに戻る。
export default function RecipeRoute() {
  const code = String(useLocalSearchParams()['#'] ?? '');
  return <RecipeScreen key={code} code={code} />;
}
