import type { PresetInput } from '@/domain/types';
import { SITE_URL } from '@/server';
import { writeRecipe } from '../../../site/r/recipe';

// プリセットの欄の内容を送るレシピのリンク。「#」のあとはサーバーに送られない。送れない内容なら null。
export function recipeUrl(preset: PresetInput): string | null {
  const code = writeRecipe(preset);
  return code === null ? null : `${SITE_URL}r/#${code}`;
}
