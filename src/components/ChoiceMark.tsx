import { View, useWindowDimensions } from 'react-native';
import { countryOf, roastOf, type CountryId, type RoastId } from '@/domain/choices';
import type { Bean } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';

// 国旗と焙煎度の色の見本は目印だけで、読み上げからは隠す。言葉は国名・焙煎度名が担う。
const hidden = { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

// 生産国の国旗。国旗を持たない国（ブレンド）では何も出さない。
// aligned なら、国旗を持たない国でも国旗と同じ幅を空け、国旗のある行と名前の左端をそろえる（選択肢の一覧）。
// 文字が大きく、印を名前の上に置くときは空けない。空きは、どの国旗とも同じ幅の白旗の絵文字を透明にして作る。
export function CountryFlag({ country, aligned = false }: { country: CountryId; aligned?: boolean }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { flag } = countryOf(country);
  if (flag !== null) return <AppText {...hidden}>{flag}</AppText>;
  if (!aligned || fontScale >= theme.layout.stackFontScale) return null;
  return <AppText {...hidden} style={{ opacity: theme.opacity.hidden }}>🏳️</AppText>;
}

export function RoastSwatch({ roast }: { roast: RoastId }) {
  const theme = useTheme();
  return (
    <View
      {...hidden}
      style={{
        width: theme.size.roastSwatch,
        height: theme.size.roastSwatch,
        borderRadius: theme.radius.full,
        borderWidth: theme.borderWidth.regular,
        borderColor: theme.colors.border,
        backgroundColor: theme.roastColors[roast],
      }}
    />
  );
}

// 豆の行の目印（名前の前の国旗、右の焙煎度の丸）と、それを言葉にした読み上げのラベル。
export function beanMarks(bean: Bean) {
  return {
    leading: bean.country && <CountryFlag country={bean.country} />,
    trailing: bean.roast && <RoastSwatch roast={bean.roast} />,
    accessibilityLabel: [bean.name, bean.roaster, bean.country && countryOf(bean.country).label, bean.roast && roastOf(bean.roast).label].filter(Boolean).join('。'),
  };
}
