import { useRef } from 'react';
import { View, useWindowDimensions, type HostInstance } from 'react-native';
import type { Pour } from '@/domain/types';
import { addedPour, pourEndStart, pourWaterStart } from '@/logic/dial';
import { POURS_MAX, spokenPour, type PourField, type PourIssue } from '@/logic/pours';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { CellGroup } from './Cell';
import { IconButton } from './Icon';
import { NumberCell } from './NumberCell';
import { useScreenReveal } from './Screen';

// いまの並びから、書き換えた並びを作る。
export type PoursUpdate = (pours: readonly Pour[]) => Pour[];

type PourTableProps = {
  // pours は 1 投目からの並び。
  pours: readonly Pour[];
  // plan は、読むだけのときに添える 1 投目からの予定。あれば累計湯量の列を出し、まだ注いでいない投目の行を続ける。
  plan?: readonly Pour[];
  // onChange がなければ読むだけになり、面を消し、1 行を「n 投目」として読み上げる。累計湯量の列は、予定があるときだけ出す。注ぎ始めと注ぎ終わりの位置は変わらない。
  onChange?: (update: PoursUpdate) => void;
  disabled?: boolean;
  issue?: PourIssue | null;
  // waterWeight は湯量で、累計湯量の始まりの値を決める。
  waterWeight: number | null;
};

const names: Record<PourField, string> = { start: '注ぎ始め', end: '注ぎ終わり', water: '累計湯量' };
const NO_PLAN: readonly Pour[] = [];

// 投目の並び。1 枚のまとまりの面に、列の名前と、番号・注ぎ始め・注ぎ終わり・累計湯量の数字を 1 行ずつ並べる。
// 書き換えられる表は、いちばん下の「投数」の行の − と ＋ で、投目を末尾から消し、末尾に足す（1 投から POURS_MAX 投まで）。
// 大きな文字では、投目ごとに 3 つの数字を縦に積み、数字の 1 つずつに名前を出す。
export function PourTable({ pours, plan = NO_PLAN, onChange, disabled, issue, waterWeight }: PourTableProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const editable = onChange !== undefined;
  const reveal = useScreenReveal();
  // 「投数」の行と、その行が動くのを待っているか。
  const actions = useRef<HostInstance>(null);
  const moving = useRef(false);
  const show = () => { if (actions.current) reveal(actions.current); };
  const resize = (update: PoursUpdate) => {
    show();
    moving.current = true;
    onChange?.(update);
  };
  const rows = [...pours, ...plan.slice(pours.length)];
  const waters = rows.map((pour) => pour.water);
  const row = (index: number, pour: Pour) => {
    const poured = index < pours.length;
    const cell = (field: PourField, start: number) => (
      <NumberCell kind={field === 'water' ? 'pourWater' : 'pourTime'} variant="number" label={`${index + 1} 投目の${names[field]}${field === 'water' ? '' : 'の時刻'}`}
        name={stacked ? names[field] : undefined} unit={field === 'water' ? 'g' : undefined} value={pour[field]} start={start} required={field === 'start'}
        onChange={onChange && ((value) => onChange((current) => current.map((item, at) => (at === index ? { ...item, [field]: value } : item))))} disabled={disabled} muted={!poured} error={issue?.index === index && issue.field === field ? issue.spoken : undefined} />
    );
    const column = !stacked && { flex: 1 };
    return (
      <View key={index} accessible={!editable} accessibilityRole={editable ? undefined : 'text'} accessibilityLanguage="ja-JP"
        accessibilityLabel={editable ? undefined : `${index + 1} 投目${poured ? '' : 'の予定'}`} accessibilityValue={editable ? undefined : { text: spokenPour(pour) }}
        style={{ flexDirection: 'row', alignItems: stacked ? 'flex-start' : 'stretch' }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: theme.size.pourNumber, minHeight: theme.size.touch, justifyContent: 'center', paddingLeft: theme.space.face }}>
          <AppText variant="number" tone="textMuted">{index + 1}</AppText>
        </View>
        <View style={{ flex: 1, flexDirection: stacked ? 'column' : 'row' }}>
          <View style={column}>{cell('start', pour.start)}</View>
          <View style={column}>{cell('end', pourEndStart(pour.start, rows[index + 1]?.start ?? null))}</View>
          <View style={column}>{(editable || index < plan.length) && cell('water', pourWaterStart(waters, index, waterWeight))}</View>
        </View>
      </View>
    );
  };
  return (
    <CellGroup shown={editable} pad={theme.space.none}>
      <View style={{ paddingTop: theme.space.md, paddingBottom: theme.space.sm, paddingRight: theme.space.inset }}>
        {!stacked && (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: theme.size.pourHead, paddingLeft: theme.size.pourNumber }}>
            {(['start', 'end', 'water'] as const).map((field) => (
              <AppText key={field} variant="field" tone="textMuted" style={{ flex: 1, paddingLeft: theme.size.pourInset }}>{field === 'water' && !editable && plan.length === 0 ? '' : names[field]}</AppText>
            ))}
          </View>
        )}
        {rows.map((pour, index) => row(index, pour))}
        {/* 行が動いたときには、下の帯が現れた分も含めて配置が決まっているので、そこで一度だけ見える所まで送る。 */}
        {onChange && (
          <View ref={actions} onLayout={() => { if (moving.current) { moving.current = false; show(); } }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: theme.space.sm, marginRight: theme.space.inset, paddingLeft: theme.space.face }}>
            <AppText variant="label" numberOfLines={1} accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityValue={{ text: `${pours.length} 投` }}>投数</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: theme.radius.full, backgroundColor: theme.colors.surfacePressed }}>
              <IconButton icon="decrease" label="最後の投目を削除" busy={disabled} disabled={pours.length <= 1}
                onPress={() => resize((current) => current.slice(0, -1))} />
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ minWidth: theme.space.xl, alignItems: 'center' }}>
                <AppText variant="label" numberOfLines={1}>{pours.length}</AppText>
              </View>
              <IconButton icon="increase" label="投目を追加" busy={disabled} disabled={pours.length >= POURS_MAX}
                onPress={() => resize((current) => [...current, addedPour(current[current.length - 1])])} />
            </View>
          </View>
        )}
      </View>
    </CellGroup>
  );
}
