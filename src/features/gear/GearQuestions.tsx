import { useWindowDimensions, View } from 'react-native';
import { AppText, Button, Fold } from '@/components';
import type { Gear } from '@/components/gear';
import { useTheme } from '@/theme';

// 2 つの問いの答え。null はまだ選んでいない。
export type Answers = { [Key in keyof Gear]: boolean | null };

export const NO_ANSWERS: Answers = { grinder: null, thermometer: null };

// 両方を選んでいれば器具の答え、そうでなければ null。
export const answeredGear = ({ grinder, thermometer }: Answers): Gear | null => (grinder === null || thermometer === null ? null : { grinder, thermometer });

// 1 つの問い。advice は「ない」側を選ぶと下に出る、器具がなくても大丈夫な理由。
function Question({ title, note, yes, no, value, advice, disabled, onChange }: {
  title: string; note?: string; yes: string; no: string; value: boolean | null; advice: string; disabled: boolean; onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  const stacked = useWindowDimensions().fontScale >= theme.layout.stackFontScale;
  return (
    <View>
      <View style={{ gap: theme.space.sm }}>
        <View>
          <AppText variant="label" accessibilityRole="header">{title}</AppText>
          {note !== undefined && <AppText variant="caption" tone="textMuted">{note}</AppText>}
        </View>
        <View style={{ flexDirection: stacked ? 'column' : 'row', gap: theme.space.sm }}>
          {[true, false].map((choice) => (
            <Button key={String(choice)} label={choice ? yes : no} tone={value === choice ? 'primary' : 'surface'} selected={value === choice} disabled={disabled}
              style={!stacked && { flex: 1 }} onPress={() => onChange(choice)} />
          ))}
        </View>
      </View>
      <Fold>
        {value === false && <AppText style={{ paddingTop: theme.space.sm }}>{advice}</AppText>}
      </Fold>
    </View>
  );
}

// 器具の 2 つの問い。初回の案内の画面と、メニューの「器具」で同じものを使う。
export function GearQuestions({ answers, disabled, onChange }: { answers: Answers; disabled: boolean; onChange: (answers: Answers) => void }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.xl }}>
      <Question title="ミルはありますか？" yes="ある" no="ない" value={answers.grinder} disabled={disabled}
        advice="お店で「ペーパードリップ用の中挽き」と頼めば大丈夫です。挽いてある粉も使えます。"
        onChange={(grinder) => onChange({ ...answers, grinder })} />
      <Question title="お湯の温度は測れますか？" note="温度計か、温度を決められるケトル" yes="測れる" no="測れない" value={answers.thermometer} disabled={disabled}
        advice="沸騰したら火を止め、1 分ほど待てば大丈夫です。"
        onChange={(thermometer) => onChange({ ...answers, thermometer })} />
    </View>
  );
}
