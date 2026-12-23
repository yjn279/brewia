import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Fade, Icon, TasteMark } from '@/components';
import { describeTaste } from '@/components/taste';
import type { Taste } from '@/domain/types';
import { useTheme } from '@/theme';

// 前回の味わいの小さな印と、提案の反映。反映できる変更があるときは、印を中に置いた全幅のボタンにする。反映すると面と文字が薄れて消え、印だけが残る。
// 提案どおりに続けるときは、続けるアイコンを添える。変わる項目と値は条件の面が示す。
// 印と「次の一杯」の読み上げの要素は、ボタンの中では読まれないので、場所を取らずに重ねる。
// taste は前回の自分の味わい、spoken は「次の一杯」の読み上げ、keep は提案どおりに続けるとき。
export function NextCup({ taste, spoken, keep, applicable, onApply }: { taste: Taste | null; spoken: string; keep: boolean; applicable: boolean; onApply: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ minHeight: theme.size.apply, justifyContent: 'center' }}>
      {([['次の一杯', spoken], ['前回の味わい', describeTaste(taste)]] as const).map(([label, value]) => value !== '' && (
        <View key={label} accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: value }} pointerEvents="none" style={StyleSheet.absoluteFill} />
      ))}
      <Fade style={StyleSheet.absoluteFill}>
        {applicable && (
          <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel="提案を反映" onPress={onApply}
            style={({ pressed }) => ({ flex: 1, borderRadius: theme.radius.full, backgroundColor: theme.colors.accentSurface, opacity: pressed ? theme.opacity.pressed : theme.opacity.resting })} />
        )}
      </Fade>
      <View pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.md }}>
        <TasteMark value={taste} tinted={applicable} />
        {keep && <Icon name="keep" tone="accent" />}
        <Fade>{applicable && <AppText variant="button" tone="accent" accessibilityElementsHidden>反映</AppText>}</Fade>
      </View>
    </View>
  );
}
