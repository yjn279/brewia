import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Blank, Button, CellGroup, ConditionCells, Header, PourTable, Screen, SwitchRow } from '@/components';
import { CellSurface, FieldName } from '@/components/Cell';
import { failed } from '@/components/dialog';
import { useGear } from '@/components/gear';
import { succeeded } from '@/components/haptic';
import { createPreset, listPresets } from '@/db';
import { useTheme } from '@/theme';
import { readRecipe, type Recipe } from '../../../site/r/recipe';
import { presetFromRecipe } from './model';

// リンクで受け取ったレシピの画面。code はリンクの「#」のあと。だれでも書ける値なので、決まりから外れていれば中身を出さない。
export function RecipeScreen({ code }: { code: string }) {
  const recipe = readRecipe(code);
  if (typeof recipe !== 'string') return <ReceivedRecipe recipe={recipe} />;
  return (
    <Screen header={<Header title="レシピ" onBack={() => router.back()} />}>
      <Blank message={recipe === 'newer' ? 'アプリを更新すると開けます。' : 'このレシピは開けません。'} />
    </Screen>
  );
}

// 読めたレシピ。「追加」を押すまで何も保存しない。挽き目の数字はミルによって粗さが違うので、切り替えたときだけプリセットに入れる。
function ReceivedRecipe({ recipe }: { recipe: Recipe }) {
  const { size, space } = useTheme();
  const { grinder } = useGear();
  const [withGrind, setWithGrind] = useState(false);
  const [busy, setBusy] = useState(false);

  // 足せたあとは busy のまま画面を閉じるので、続けて押しても 2 つは足さない。
  async function add() {
    if (busy) return;
    setBusy(true);
    try {
      await createPreset(presetFromRecipe(recipe, withGrind, await listPresets()));
    } catch (cause) {
      failed('プリセットに追加できませんでした', 'もう一度「追加」を押してください。', cause);
      setBusy(false);
      return;
    }
    succeeded('プリセットに追加しました');
    router.back();
  }

  return (
    <Screen header={<Header title="レシピ" busy={busy} onBack={() => router.back()} />}
      footer={<Button label="追加" accessibilityLabel="プリセットに追加" busy={busy} onPress={() => { void add(); }} />}>
      <View style={{ gap: space.gap }}>
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="名前" accessibilityValue={{ text: recipe.name }}
          style={{ minHeight: size.field, paddingHorizontal: space.face, paddingVertical: size.fieldInset, gap: space.hair }}>
          <CellSurface />
          <FieldName label="名前" />
          <AppText variant="label" name>{recipe.name}</AppText>
        </View>
        <ConditionCells conditions={recipe} />
        {recipe.grind !== null && grinder && (
          <CellGroup>
            <SwitchRow name="挽き目も追加" hint="挽き目の数字は、ミルによって粗さが違います。" value={withGrind} onChange={setWithGrind} />
          </CellGroup>
        )}
        {recipe.pours.length > 0 && <PourTable pours={[]} plan={recipe.pours} waterWeight={recipe.waterWeight} />}
      </View>
    </Screen>
  );
}
