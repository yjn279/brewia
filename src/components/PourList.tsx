import { View, useWindowDimensions } from 'react-native';
import type { PourField, PourIssue } from '@/logic/pours';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { ClockField } from './ClockField';
import { Icon } from './Icon';
import { NumberField } from './NumberField';
import { spokenPour, type PourForm } from './conditions';

// 番号の丸。「何投目」を示す。
// 直径は theme の badge を下限に、拡大した数字の行の高さと枠が収まる大きさまで広げ、どの文字の大きさでも正円にする。
function OrdinalBadge({ number, tone = 'textMuted' }: { number: number; tone?: 'textMuted' | 'accent' }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const scale = theme.maxFontScale.caption === 0 ? fontScale : Math.min(fontScale, theme.maxFontScale.caption);
  const diameter = Math.max(theme.size.badge, Math.ceil(theme.typography.caption.lineHeight * scale + theme.borderWidth.regular * 2));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{
      width: diameter, height: diameter, borderRadius: theme.radius.full, alignItems: 'center', justifyContent: 'center',
      borderWidth: theme.borderWidth.regular, borderColor: tone === 'accent' ? theme.colors.accent : theme.colors.border,
    }}>
      <AppText variant="caption" tone={tone}>{number}</AppText>
    </View>
  );
}

type PourListProps = {
  // pours は投目ごとの欄の文字（並びは 1 投目から）。
  pours: readonly PourForm[];
  // onChange があると、注ぎ始め・注ぎ終わり・累計湯量がその場で書き換えられる欄になり、issue の示す欄だけが危険色の輪郭になる。
  // ないと読むだけの数字になり、1 行を「n 投目」として読み上げる。どちらでも、数字の位置と高さは変わらない。
  onChange?: (index: number, field: PourField, value: string) => void;
  issue?: PourIssue | null;
  // live は計測が進んでいること。注いでいる投目は注ぎ終わりの代わりに強調色の点を出し、「累計湯量」の名前と列は場所を残して隠す。
  live?: boolean;
};

// 投目の並び（1 投目から順に上から下へ）。1 行に、番号の丸・注ぎ始め・注ぎ終わり・累計湯量。累計湯量の列の上に「累計湯量」を 1 つだけ出す。
// 注ぎ始めと注ぎ終わりは、投目のボタンと同じアイコンで見分ける。行の上下に余白を取り、行を重ねても番号の丸どうしが接しない。
// 大きな文字では、累計湯量を行の下に積む。
export function PourList({ pours, onChange, issue = null, live = false }: PourListProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const editable = onChange !== undefined;
  // 累計湯量の列。見出しと欄を列の中ほど（積むときは左端）にそろえ、欄は数字の桁に合わせた幅にする。
  const water = { width: stacked ? undefined : theme.size.pourWater, alignItems: stacked ? 'flex-start' : 'center', opacity: live ? 0 : 1 } as const;
  const errorOf = (index: number, field: PourField) => (issue?.index === index && issue.field === field ? issue : undefined);
  return (
    <View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[water, { alignSelf: stacked ? 'flex-start' : 'flex-end' }]}>
        <AppText variant="overline" tone="textMuted">累計湯量</AppText>
      </View>
      {pours.map((pour, index) => {
        const n = index + 1;
        const current = live && pour.end === '';
        const time = (field: 'start' | 'end', name: string) => (
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>
            <Icon name={field === 'start' ? 'pourStart' : 'pourEnd'} size="small" tone={current ? 'accent' : 'textMuted'} />
            {field === 'end' && current
              ? <View style={{ width: theme.size.tasteDot, height: theme.size.tasteDot, borderRadius: theme.radius.full, backgroundColor: theme.colors.accent }} />
              : <ClockField label={`${n} 投目の${name}の時刻`} value={pour[field]} editable={editable} variant="number"
                onChange={(value) => onChange?.(index, field, value)} error={errorOf(index, field)} />}
          </View>
        );
        return (
          <View key={index} style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : 'center', gap: stacked ? theme.space.xs : theme.space.lg }}>
            {/* 読むだけのときは、行が「n 投目」として注ぎ始めから累計湯量までを読み上げる。 */}
            <View accessible={!editable} accessibilityRole={editable ? undefined : 'text'} accessibilityLanguage="ja-JP"
              accessibilityLabel={editable ? undefined : `${n} 投目`} accessibilityValue={editable ? undefined : { text: spokenPour(pour) }}
              style={{ flex: stacked ? undefined : 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.lg, minHeight: theme.size.touch, paddingVertical: theme.space.sm }}>
              <OrdinalBadge number={n} tone={current ? 'accent' : 'textMuted'} />
              {time('start', '注ぎ始め')}
              {time('end', '注ぎ終わり')}
            </View>
            {/* 読むだけのときの累計湯量は行の読み上げに入るので、欄の読み上げは隠す。 */}
            <View accessibilityElementsHidden={!editable} importantForAccessibility={editable ? 'auto' : 'no-hide-descendants'} style={water}>
              <NumberField label={`${n} 投目の累計湯量、グラム`} value={pour.water} unit="g" editable={editable} variant="number"
                onChangeText={(value) => onChange?.(index, 'water', value)} error={errorOf(index, 'water')} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
