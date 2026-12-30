import type { ComponentProps } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { AppText, Button, Fade, Tip } from '@/components';
import { useTheme } from '@/theme';

// 次の一杯の提案の反映。反映できる変更があるあいだだけ出し、反映すると薄れて消える。変わる項目と値は条件の面が、注ぎ方の変更は左の文 planText が示す。文がなければ、ボタンを幅いっぱいにする。
// 大きな文字では、文をボタンの上に置く。tip は、反映の吹き出しに渡すもの。
export function NextCup({ applicable, planText, onApply, tip }: { applicable: boolean; planText: string; onApply: () => void; tip: Pick<ComponentProps<typeof Tip>, 'ref' | 'last'> }) {
  const { layout, size, space } = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= layout.stackFontScale;
  const beside = planText !== '' && !stacked;
  return (
    <>
      <View style={{ minHeight: size.touch }}>
        <Fade>
          {applicable && (
            <View style={beside ? { flexDirection: 'row', alignItems: 'center', gap: space.md } : { gap: space.sm }}>
              {planText !== '' && (
                <AppText accessible={false} variant="overline" tone="accent" numberOfLines={beside ? 2 : undefined} adjustsFontSizeToFit={beside} style={beside && { flex: 1 }}>{planText}</AppText>
              )}
              <Button label="反映" accessibilityLabel="提案を反映" tone="accentSurface" size="small" onPress={onApply} style={beside && { minWidth: size.apply }} />
            </View>
          )}
        </Fade>
      </View>
      <Tip {...tip} id={applicable ? 'apply' : null} points="up" at={beside ? { right: size.apply / 2 } : undefined} />
    </>
  );
}
