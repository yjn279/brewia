import { View } from 'react-native';
import { countryOf, roastOf, type CountryId, type RoastId } from '@/domain/choices';
import type { Bean, Brew } from '@/domain/types';
import { previousTaste } from '@/logic/defaults';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { describeTaste } from './taste';
import { TasteMark } from './TasteMap';

// 国旗と焙煎度の色の見本は目印だけで、読み上げからは隠す。言葉は国名・焙煎度名が担う。
const hidden = { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

// 生産国の国旗。国旗を持たない国（ブレンド）では何も出さない。small は一覧の行の 2 行目の大きさ。
export function CountryFlag({ country, small = false }: { country: CountryId; small?: boolean }) {
  const { flag } = countryOf(country);
  return flag === null ? null : <AppText {...hidden} variant={small ? 'caption' : 'body'}>{flag}</AppText>;
}

// 焙煎度の色の見本の丸。large は一覧の行の大きさ。
export function RoastSwatch({ roast, large = false }: { roast: RoastId; large?: boolean }) {
  const theme = useTheme();
  const diameter = large ? theme.size.roastSwatchLarge : theme.size.roastSwatch;
  return <View {...hidden} style={{ width: diameter, height: diameter, borderRadius: theme.radius.full, backgroundColor: theme.roastColors[roast] }} />;
}

// 豆の行の 2 行目。国旗、ロースターの順で、空のものは場所も空けない。
function BeanOrigin({ bean }: { bean: Bean }) {
  return (
    <View style={{ flexDirection: 'row', gap: useTheme().space.xs }}>
      {bean.country && <CountryFlag country={bean.country} small />}
      {bean.roaster !== '' && <AppText variant="caption" tone="textMuted">{bean.roaster}</AppText>}
    </View>
  );
}

// 豆の行の中身。左に焙煎度の丸（未設定なら幅だけ）、名前とその下に国旗とロースター、右に前回の味わいの印（淹れたことがなければ出さない）。
// 読み上げのラベルは、目印を言葉にして足す。brews はすべての抽出。
export function beanRow(bean: Bean, brews: readonly Brew[]) {
  const previous = previousTaste(brews, bean.id);
  return {
    title: bean.name,
    description: <BeanOrigin bean={bean} />,
    leading: bean.roast && <RoastSwatch roast={bean.roast} large />,
    trailing: previous !== undefined && <TasteMark value={previous} />,
    accessibilityLabel: [
      bean.name, bean.roaster, bean.country && countryOf(bean.country).label, bean.roast && roastOf(bean.roast).label,
      previous !== undefined && `前回の味わい、${describeTaste(previous)}`,
    ].filter(Boolean).join('。'),
  };
}
