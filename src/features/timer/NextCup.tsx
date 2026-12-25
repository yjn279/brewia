import { View } from 'react-native';
import { Button, Fade } from '@/components';
import { useTheme } from '@/theme';

// 次の一杯の提案の反映。反映できる変更があるあいだだけ全幅のボタンを出し、反映するとボタンが薄れて消える。変わる項目と値は条件の面が、注ぎ方の変更はボタンの上の文が示す。
export function NextCup({ applicable, onApply }: { applicable: boolean; onApply: () => void }) {
  return (
    <View style={{ minHeight: useTheme().size.button }}>
      <Fade>
        {applicable && <Button label="反映" accessibilityLabel="提案を反映" tone="accentSurface" onPress={onApply} />}
      </Fade>
    </View>
  );
}
