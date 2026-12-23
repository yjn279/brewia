import { View } from 'react-native';
import { countryOf, roastOf, type CountryId, type RoastId } from '@/domain/choices';
import type { Bean } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';

// 国旗と焙煎度の色の見本は目印だけで、読み上げからは隠す。言葉は国名・焙煎度名が担う。
const hidden = { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

// 生産国の国旗。国旗を持たない国（ブレンド）では何も出さない。
export function CountryFlag({ country }: { country: CountryId }) {
  const { flag } = countryOf(country);
  return flag === null ? null : <AppText {...hidden}>{flag}</AppText>;
}

// 焙煎度の色の見本の丸。large は一覧の行の大きさ。
export function RoastSwatch({ roast, large = false }: { roast: RoastId; large?: boolean }) {
  const theme = useTheme();
  const diameter = large ? theme.size.roastSwatchLarge : theme.size.roastSwatch;
  return <View {...hidden} style={{ width: diameter, height: diameter, borderRadius: theme.radius.full, backgroundColor: theme.roastColors[roast] }} />;
}

// 豆の行の中身。左に焙煎度の丸（未設定なら幅だけ）、名前とロースター、右に国旗。読み上げのラベルは、目印を言葉にして足す。
export function beanRow(bean: Bean) {
  return {
    title: bean.name,
    description: bean.roaster === '' ? null : <AppText variant="caption" tone="textMuted">{bean.roaster}</AppText>,
    leading: bean.roast && <RoastSwatch roast={bean.roast} large />,
    trailing: bean.country && <CountryFlag country={bean.country} />,
    accessibilityLabel: [bean.name, bean.roaster, bean.country && countryOf(bean.country).label, bean.roast && roastOf(bean.roast).label].filter(Boolean).join('。'),
  };
}
