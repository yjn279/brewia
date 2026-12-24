import { StyleSheet, View } from 'react-native';
import { Button, Fade } from '@/components';
import { useTheme } from '@/theme';

// 次の一杯の提案の反映。反映できる変更があるあいだだけ全幅のボタンを出し、反映するとボタンごと薄れて消える。変わる項目と値は条件の面が示す。
// 「次の一杯」の読み上げの要素は、ボタンの中では読まれないので、場所を取らずに重ねる。spoken はその値。
export function NextCup({ spoken, applicable, onApply }: { spoken: string; applicable: boolean; onApply: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ minHeight: theme.size.button }}>
      {spoken !== '' && (
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spoken }} pointerEvents="none" style={StyleSheet.absoluteFill} />
      )}
      <Fade>
        {applicable && <Button label="反映" accessibilityLabel="提案を反映" tone="accentSurface" onPress={onApply} />}
      </Fade>
    </View>
  );
}
