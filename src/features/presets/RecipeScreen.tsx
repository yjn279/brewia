import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Blank, Button, CellGroup, ConditionCells, Header, PourTable, Screen, SwitchRow } from '@/components';
import { failed } from '@/components/dialog';
import { useGear } from '@/components/gear';
import { succeeded } from '@/components/haptic';
import { createPreset, listPresets } from '@/db';
import { useTheme } from '@/theme';
import { presetFromRecipe } from './model';
import { readRecipe, type Recipe } from './recipe';

// リンクで受け取ったレシピの画面。code はリンクの「#」のあと。だれでも書ける値なので、決まりから外れていれば中身を出さず、「追加」を押すまで何も保存しない。
export function RecipeScreen({ code }: { code: string }) {
  const recipe = readRecipe(code);
  if (typeof recipe !== 'string') return <ReceivedRecipe recipe={recipe} />;
  return (
    <Screen header={<Header title="レシピ" onBack={() => router.back()} />}>
      <Blank message={recipe === 'newer' ? 'アプリを更新すると開けます。' : 'このレシピは開けません。'} />
    </Screen>
  );
}

// 読めたレシピ。挽き目の数字はミルによって粗さが違うので、同じミルを使う人が切り替えたときだけ、プリセットに入れる。
function ReceivedRecipe({ recipe }: { recipe: Recipe }) {
  const { space } = useTheme();
  const { grinder } = useGear();
  const [withGrind, setWithGrind] = useState(false);
  const [busy, setBusy] = useState(false);

  async function add() {
    if (busy) return;
    setBusy(true);
    try {
      await createPreset(presetFromRecipe(recipe, withGrind, await listPresets()));
    } catch (cause) {
      failed('プリセットに追加できませんでした', 'もう一度「追加」を押してください。', cause);
      return;
    } finally {
      setBusy(false);
    }
    succeeded('プリセットに追加しました');
    router.back();
  }

  return (
    <Screen header={<Header title="レシピ" busy={busy} onBack={() => router.back()} />}
      footer={<Button label="追加" accessibilityLabel="プリセットに追加" busy={busy} onPress={() => { void add(); }} />}>
      <View style={{ gap: space.sm }}>
        <View>
          <AppText variant="caption" tone="textMuted">共有されたレシピ</AppText>
          <AppText variant="figure" name>{recipe.name}</AppText>
        </View>
        <ConditionCells conditions={recipe} />
        {recipe.grind !== null && <AppText variant="caption" tone="textMuted">挽き目の数字は、ミルによって粗さが違います。</AppText>}
        {recipe.grind !== null && grinder && <CellGroup><SwitchRow name="挽き目も追加" value={withGrind} disabled={busy} onChange={setWithGrind} /></CellGroup>}
        {recipe.pours.length > 0 && <PourTable pours={[]} plan={recipe.pours} waterWeight={recipe.waterWeight} />}
      </View>
    </Screen>
  );
}
