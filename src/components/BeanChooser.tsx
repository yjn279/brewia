import { useState } from 'react';
import { Pressable } from 'react-native';
import type { Bean } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { beanMarks } from './ChoiceMark';
import { Fade } from './Fade';
import { Icon } from './Icon';
import { OptionSheet } from './SelectField';

// 使う豆。豆の名前（大きな文字でも 2 行まで）と、選び直せることを示す上下の山形。豆なしは豆のアイコンと山形。押すと豆の一覧（先頭は「-」で、読み上げは「なし」。行は豆の一覧と同じく名前の前に国旗、右に焙煎度の丸）が下から出る。
// locked は選び直せない間（計測中）。豆の名前は同じ位置と色のまま、山形だけが場所を残して薄れて消える。
export function BeanChooser({ bean, beans, onChoose, disabled = false, locked = false }: {
  bean: Bean | null; beans: readonly Bean[]; onChoose: (bean: Bean | null) => void; disabled?: boolean; locked?: boolean;
}) {
  const theme = useTheme();
  const scale = useTextScale('label');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole={locked ? 'text' : 'button'}
        accessibilityLanguage="ja-JP"
        accessibilityLabel="使う豆"
        accessibilityValue={{ text: bean ? [bean.name, bean.roaster].filter(Boolean).join('、') : 'なし' }}
        accessibilityHint={locked ? undefined : '選択肢を開きます'}
        accessibilityState={locked ? undefined : { disabled, expanded: open }}
        disabled={locked ? undefined : disabled}
        onPress={locked ? undefined : () => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', alignSelf: 'center', flexShrink: 1, maxWidth: '100%', gap: theme.space.sm,
          minHeight: theme.size.touch, paddingHorizontal: theme.space.lg, justifyContent: 'center',
          opacity: pressed && !locked ? theme.opacity.pressed : theme.opacity.resting,
        })}
      >
        {bean
          ? <AppText variant="label" tone={disabled && !locked ? 'disabledText' : 'text'} oneLine name maxLines={2}>{bean.name}</AppText>
          : <Icon name="beans" tone={disabled && !locked ? 'disabledText' : 'text'} scale={scale} />}
        <Fade shown={!locked}><Icon name="choose" tone="accent" size="small" scale={scale} /></Fade>
      </Pressable>
      {!locked && <OptionSheet
        title="豆"
        open={open}
        value={bean ? String(bean.id) : null}
        options={beans.map((candidate) => ({ value: String(candidate.id), label: candidate.name, description: candidate.roaster, ...beanMarks(candidate) }))}
        emptyLabel="なし"
        onClose={() => setOpen(false)}
        onChoose={(id) => {
          const chosen = id === null ? null : beans.find((candidate) => String(candidate.id) === id);
          if (chosen === undefined) throw new Error('選択した豆が見つかりません。');
          onChoose(chosen);
          setOpen(false);
        }}
      />}
    </>
  );
}
