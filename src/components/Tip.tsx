import { useEffect, useState, type Ref } from 'react';
import { Animated, AppState, Pressable, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { Fold, useReduceMotion } from './Fade';
import { Icon } from './Icon';
import { BASICS, finishTip, useTip, type TipId } from './tips';

// 文。2 つに分けたものは、2 行にする。文字を標準より大きくしているときは、分けずに続ける。
const texts: Record<TipId, readonly string[]> = {
  number: ['タップして豆やお湯の量を決めます'],
  dial: ['左右に回すと数字が変わります'],
  start: ['お湯を注ぎ始めるときにタップします'],
  pourEnd: ['お湯を注ぎ終えたらタップします'],
  pourStart: ['次のお湯を注ぎ始めたらタップします'],
  finish: ['コーヒーが落ちきったらタップします'],
  review: ['違うところがあればタップして直し、', '「確定」で味わいの記録に進みます'],
  taste: ['飲んだ味に近い所へ丸を動かします'],
  apply: ['提案した淹れ方に変えます'],
  people: ['一緒に飲んだ人にも、', '味わいを書いてもらえます'],
  invite: ['名前を入れて「＋」をタップすると、', 'その人に見せる QR コードが出ます'],
  bean: ['豆を登録しておくと、', '豆ごとに次の淹れ方を提案します'],
  addBean: ['淹れる豆をここから登録します'],
  photo: ['袋の写真を撮ると、', '豆の情報が自動で入ります'],
  record: ['記録はタップしてあとから直せます'],
  addRecord: ['タイマーを使わなかった一杯も、', 'ここから記録できます'],
  savePreset: ['この淹れ方をプリセットに登録すると、', '次から選ぶだけで使えます'],
  preset: ['登録した淹れ方は、ここから選べます'],
  filter: ['豆や生産国で絞り込んだり、', '並び順を変えたりできます'],
};

// 矢印の真ん中の位置（pt）。置いた枠の左端か右端からの長さ。
export type TipAt = { left: number } | { right: number };

type TipProps = {
  // id は、いまの画面で次の操作を示す吹き出し。なければ null。もうできた操作なら出ない。ほかの吹き出しが先なら、それが済むまで待つ。
  id: TipId | null;
  // points は矢印の向き。up は指すもののすぐ下に、down はすぐ上に置く。
  points: 'up' | 'down';
  // at は指すものの真ん中。省くと枠の中央で、本体も中央に置く。左端からなら本体を左に、右端からなら右に寄せる。
  at?: TipAt;
  // last は、文の前に添える前回の味わい（「酸っぱかった」）。
  last?: string;
  // held は、順番は来ていても、いまは出せない間（ダイヤルの下の帯など）。後の順のものも、先に出さずに待たせる。
  held?: boolean;
  style?: StyleProp<ViewStyle>;
  // ref は場所を取っている範囲で、上端か下端が指すものに接している。出ていない間は空。
  ref?: Ref<HostInstance>;
};

// 矢印の付いた吹き出し。指すものの隣に、幅いっぱいの枠で場所を取って置く。何にも重ならず、下のものを押し下げる（down では、上のものを押し上げる）。
// 閉じるか、指した操作をすると、薄れて消えながら場所が詰まる。画面が前にあるあいだだけ出し、画面全体で 1 度に 1 つだけにする。
export function Tip({ id, points, at, last, held = false, style, ref }: TipProps) {
  const wanted = useIsFocused() ? id : null;
  const current = useTip(wanted);
  // 出す 1 つが決まるまでは何も描かない。決まってから置くので、開いた画面には、場所が開く動きなしで初めから出ている。
  if (current === undefined) return null;
  return (
    <Fold ref={ref} style={[{ justifyContent: points === 'up' ? 'flex-start' : 'flex-end' }, style]}>
      {wanted !== null && current === wanted && !held && <Bubble key={wanted} id={wanted} last={last} points={points} at={at} />}
    </Fold>
  );
}

// 上端の行の、右のアイコンを指す吹き出し。上端の行（Header）のすぐ下に置き、下の全体を押し下げる。place は、右端から数えたアイコンの順で、右端が 0。
export function HeaderTip({ id, place }: { id: TipId | null; place: 0 | 1 }) {
  const { size, space } = useTheme();
  // 上端の行の下の余白を、吹き出しの下へ移す。
  return <Tip id={id} points="up" at={{ right: size.icon / 2 + place * size.touch }} style={{ marginTop: -space.sm, marginBottom: space.sm, marginHorizontal: space.edge }} />;
}

// 吹き出しの形。矢印の先を中心にして現れ、どこを押しても閉じる。
function Bubble({ id, last, points, at }: { id: TipId; last?: string; points: 'up' | 'down'; at?: TipAt }) {
  const { colors, motion, opacity, radius, space, tip } = useTheme();
  const still = useReduceMotion();
  const textScale = useTextScale('button');
  const [pressed, setPressed] = useState(false);
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) { shown.setValue(1); return; }
    const animation = Animated.timing(shown, { toValue: 1, duration: motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [shown, still, motion]);
  // 使わなくてもよい機能の吹き出しは、読めるだけの間出ていれば、消えたときに二度と出さないことにする。アプリが裏にある間は数えない。
  useEffect(() => {
    if (BASICS.includes(id)) return;
    let seen = 0;
    let since: number | null = AppState.currentState === 'background' ? null : Date.now();
    const pause = () => {
      if (since !== null) seen += Date.now() - since;
      since = null;
    };
    const subscription = AppState.addEventListener('change', (next) => {
      pause();
      if (next === 'active') since = Date.now();
    });
    return () => {
      subscription.remove();
      pause();
      if (seen >= tip.read) finishTip(id);
    };
  }, [id, tip]);
  const lines = last === undefined ? texts[id] : [`前回は${last}ので、`, ...texts[id]];
  const { width, height, radius: round, root } = tip.arrow;
  const [near, nearMargin, nearPadding, nearCorner] = points === 'up' ? (['top', 'marginTop', 'paddingTop', 'borderTopLeftRadius'] as const)
    : (['bottom', 'marginBottom', 'paddingBottom', 'borderBottomRightRadius'] as const);
  // 矢印は、先になる角だけを丸めた正方形を 45 度回した形の半分で、残りの半分は本体に隠れる。half は対角線の半分で、先の丸みで縮む分と、根元を沈める分だけ高さより長い。
  const half = height + root + round * (Math.SQRT2 - 1);
  const side = half * Math.SQRT2;
  const [edge, align, margin] = at === undefined ? ([null, 'center', null] as const) : 'left' in at ? (['left', 'flex-start', 'marginLeft'] as const) : (['right', 'flex-end', 'marginRight'] as const);
  const reach = at === undefined ? 0 : 'left' in at ? at.left : at.right;
  // 指すものが枠の端に近いときは、矢印の根元が本体の角の丸みに少し掛かるところまで、本体を枠の外へ出す。沈めた根元が丸みに届くので、段は付かない。
  const out = edge === null ? 0 : Math.min(0, reach - tip.corner);
  return (
    <Animated.View style={{ [nearMargin]: tip.gap, transformOrigin: edge === null ? near : [edge === 'left' ? reach : '100%', points === 'up' ? 0 : '100%', 0], opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [tip.from, 1] }) }] }}>
      <View style={{ [nearPadding]: height, opacity: pressed ? opacity.pressed : opacity.resting }}>
        <View style={[{ position: 'absolute', [near]: height + root - side / 2 }, edge === null ? { left: 0, right: 0, alignItems: 'center' } : { [edge]: reach - side / 2 }]}>
          <View style={{ width: side, height: side, [nearCorner]: round, backgroundColor: colors.tip, transform: [{ scaleX: width / (2 * half) }, { rotate: '45deg' }] }} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel={lines.join('')} accessibilityHint="押すと閉じます"
          onPress={() => finishTip(id)} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
          style={{
            flexDirection: 'row', alignItems: 'center', gap: tip.between, alignSelf: align, ...(margin && { [margin]: out }),
            paddingVertical: tip.inset, paddingHorizontal: space.lg, borderRadius: radius.outer, backgroundColor: colors.tip,
          }}>
          <AppText variant="button" tone="onTip">{lines.join(textScale > 1 ? '' : '\n')}</AppText>
          <Icon name="close" tone="onTip" size="mark" scale={textScale} />
        </Pressable>
      </View>
    </Animated.View>
  );
}
