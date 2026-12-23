import { useEffect, useState } from 'react';
import { AccessibilityInfo, PixelRatio, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CellRow, ConditionCells, Fade, Icon, NumberCell, PourTable, QrCode, TasteMap, TasteMark } from '@/components';
import { conditionFields, type ConditionField } from '@/components/conditions';
import { describeTaste } from '@/components/taste';
import { personLabel, SELF_ID, tasteOf } from '@/domain/people';
import type { BrewConditions, Person, Taste } from '@/domain/types';
import { NameField } from '@/features/people/PersonScreen';
import { SITE_URL } from '@/features/records/invite';
import { Clock } from '@/features/timer/Clock';
import { applySuggestion, editCondition, previousBrew, spokenSuggestion, suggestionDeltas, timerSuggestion, type ReadyState } from '@/features/timer/model';
import { NextCup } from '@/features/timer/NextCup';
import { PourButton } from '@/features/timer/PourButton';
import { dialStarts } from '@/logic/dial';
import { useTheme } from '@/theme';
import { Hint } from './Hint';
import { BEFORE_POURS, practiceFriends, practicePour, practiceTimer } from './model';
import { Page } from './Page';

// どのページも同じ決まり。current はこのページで止まっていること、hint は最初に触る部品をふくらませること。onTouch は、その部品に触れたときに呼ぶ。
export type PageState = { current: boolean; hint: boolean; onTouch: () => void };

function haptic(feedback: Promise<void>) {
  feedback.catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
}

// 1 ページ目。条件の数字を押して、ダイヤルで決める。
export function NumbersPage({ current, hint, onTouch, conditions, onChange }: PageState & { conditions: BrewConditions; onChange: (field: ConditionField, value: number | null) => void }) {
  const theme = useTheme();
  return (
    <Page say="数字を押して、回す" gap={theme.guide.gap.conditions} dial current={current}>
      <View onTouchStart={onTouch}>
        <ConditionCells conditions={conditions} onChange={onChange} />
        {hint && <WaterHint conditions={conditions} />}
      </View>
    </Page>
  );
}

// 湯量の面のふくらみ。面は組の角で切られていて、そのままでは大きくできないので、同じ面を同じ位置に重ねる。
function WaterHint({ conditions }: { conditions: BrewConditions }) {
  const theme = useTheme();
  const [bean, water] = conditionFields.map(({ field, name, unit }) => (
    <NumberCell key={field} kind={field} label={name} name={name} unit={unit} value={conditions[field]} start={dialStarts[field]} onChange={() => {}} />
  ));
  return (
    <View pointerEvents="none" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
      <CellRow>
        <View style={{ opacity: theme.opacity.hidden }}>{bean}</View>
        <Hint on style={{ borderTopRightRadius: theme.radius.outer, overflow: 'hidden' }}>{water}</Hint>
      </CellRow>
    </View>
  );
}

// 2 ページ目。注ぐたびに押すボタンで、時計が動き、投目の行が増える。ボタンは、行が増えても動かないように行の上に置く。
export function PoursPage({ current, hint, onTouch }: PageState) {
  const theme = useTheme();
  const [state, setState] = useState(BEFORE_POURS);
  const { startedAt, endedAt, pours } = state;
  const press = () => {
    haptic(startedAt === null ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync());
    setState(practicePour(state, Date.now()));
  };
  return (
    <Page say="注ぐたびに、押す" gap={theme.guide.gap.clock} current={current}>
      <View style={{ gap: theme.space.xl }}>
        <Clock startedAt={startedAt} endedAt={endedAt} failed={false} />
        <Hint on={hint}>
          <View onTouchStart={onTouch}><PourButton pours={endedAt === null ? pours : pours.slice(0, -1)} disabled={endedAt !== null} onPress={press} /></View>
        </Hint>
        <Fade>{pours.length > 0 && <PourTable pours={pours} waterWeight={null} live={endedAt === null} />}</Fade>
      </View>
    </Page>
  );
}

// 3 ページ目。飲んだ味わいを 3×3 から選ぶ。
export function TastePage({ current, hint, onTouch, self, taste, onChange }: PageState & { self: Person; taste: Taste | null; onChange: (taste: Taste | null) => void }) {
  const theme = useTheme();
  return (
    <Page say="飲んだら、1 回押す" gap={theme.guide.gap.part} current={current}>
      <View onTouchStart={onTouch}>
        <TasteMap people={[{ name: personLabel(self), taste }]} selected={0} onChange={onChange} />
        {hint && taste === null && <BeadHint />}
      </View>
    </Page>
  );
}

// 真ん中の左の粒のふくらみ。未記録の図の粒と同じ位置・大きさ・色の丸を重ねる。
function BeadHint() {
  const { space, radius, tasteColors, tasteMap: { axis, beads } } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const left = axis.width * Math.min(fontScale, axis.scale) + axis.gap;
  const ratio = (width - 2 * space.edge - left) / beads.side;
  const at = (center: number) => PixelRatio.roundToNearestPixel(center * ratio);
  const diameter = beads.even * ratio;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: left + at(beads.evenCenters[0]) - diameter / 2, top: at(beads.evenCenters[1]) - diameter / 2 }}>
      <Hint on><View style={{ width: diameter, height: diameter, borderRadius: radius.full, backgroundColor: tasteColors[1][0] }} /></Hint>
    </View>
  );
}

// 4 ページ目。1 ページ目の条件と 3 ページ目の味わいを前回の一杯とみなした、次の一杯の提案。
// 豆の面がないので、前回の味わいの印は「反映」の中に置く。提案どおりに続けるときは、印に続けるアイコンを添えて同じ所に出す。
export function NextPage({ current, hint, onTouch, conditions, taste }: PageState & { conditions: BrewConditions; taste: Taste | null }) {
  const theme = useTheme();
  const [state, setState] = useState<ReadyState>(() => practiceTimer(conditions, taste));
  const previous = previousBrew(state);
  const suggestion = timerSuggestion(state);
  if (!previous || !suggestion) throw new Error('練習の一杯がありません。');
  const deltas = suggestionDeltas(suggestion, state.conditions, suggestion.key === state.appliedSuggestionKey);
  const last = tasteOf(previous, SELF_ID);
  const applicable = Object.values(deltas).some((delta) => delta.look === 'pending');
  const apply = () => {
    setState(applySuggestion(state));
    haptic(Haptics.selectionAsync());
    AccessibilityInfo.announceForAccessibility('提案を反映しました');
  };
  return (
    <Page say="次の一杯が決まる" gap={theme.guide.gap.conditions} dial current={current}>
      <View style={{ gap: theme.space.md }}>
        <ConditionCells conditions={state.conditions} deltas={deltas} onChange={(field, value) => setState((before) => editCondition(before, field, value) as ReadyState)} />
        <Hint on={hint && applicable}>
          <View onTouchStart={onTouch}>
            <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="前回の味わい" accessibilityValue={{ text: describeTaste(last) }}
              pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.md }]}>
              {suggestion.kind === 'keep' && <><TasteMark value={last} /><Icon name="keep" tone="accent" /></>}
            </View>
            <NextCup mark={<TasteMark value={last} tinted />} spoken={spokenSuggestion(suggestion, deltas)} applicable={applicable} onApply={apply} />
          </View>
        </Hint>
      </View>
    </Page>
  );
}

// 5 ページ目。QR コードを押すと、同じ所が 3×3 に替わり、一緒に飲んだ人の名前の札が 1 つずつ現れる。
// 名前は練習ではなく、「自分」の画面と同じ欄で、同じように保存する。others は一緒に飲む人。
export function PeoplePage({ current, hint, onTouch, self, others, onRenamed, taste, onChange }: PageState & {
  self: Person; others: Person[]; onRenamed: () => Promise<void>; taste: Taste | null; onChange: (taste: Taste | null) => void;
}) {
  const theme = useTheme();
  const [invited, setInvited] = useState(false);
  const [arrived, setArrived] = useState(0);
  const friends = practiceFriends(self.name);
  const waiting = invited && arrived < friends.length;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setArrived((count) => count + 1);
      haptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    }, theme.guide.arrival);
    return () => clearTimeout(timer);
  }, [waiting, arrived, theme]);
  const people = [{ name: personLabel(self), taste }, ...friends.map((friend, index) => (index < arrived ? friend : { ...friend, taste: null }))];
  return (
    <Page say="一緒に飲んだ人も書ける" gap={theme.guide.gap.part} current={current}>
      <View style={{ gap: theme.space.xl }}>
        <NameField key={self.name} person={self} others={others} disabled={false} onRenamed={onRenamed} />
        {/* 3×3 に替わっても上の部品が動かないように、3×3 の入る正方形を初めから空けておく。 */}
        <View style={{ aspectRatio: 1 }}>
          <Fade appears>{invited && <TasteMap people={people} selected={0} onChange={onChange} />}</Fade>
          <Fade style={{ position: 'absolute', alignSelf: 'center' }}>
            {!invited && (
              <Hint on={hint}>
                <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel="招待の QR コード" onTouchStart={onTouch} onPress={() => setInvited(true)}>
                  <QrCode value={SITE_URL} />
                </Pressable>
              </Hint>
            )}
          </Fade>
        </View>
      </View>
    </Page>
  );
}
