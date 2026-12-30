import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { AppText, CountryMark, Fade, Header, IconButton, OptionList, RowChoice, RowFacts, RowMark, Sheet, SheetPages } from '@/components';
import { spokenWeights, weightText } from '@/components/conditions';
import { confirm } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { deletePreset, updatePreset } from '@/db';
import { countryOf } from '@/domain/choices';
import type { Preset, PresetInput } from '@/domain/types';
import { selectedPreset } from '@/logic/defaults';
import { useTheme } from '@/theme';
import { PresetForm, usePresetForm } from './PresetForm';

type ChoosePreset = {
  presets: Preset[];
  busy: boolean;
  // null は、どれも選ばないこと。
  onChoose: (id: number | null) => void;
  // write でプリセットを書き換え、一覧がその内容になったら done を行う。できなければ failure を知らせ、書きかけを残す。
  onChange: (write: () => Promise<void>, done: () => void, failure: [title: string, message: string]) => void;
};

const poursText = (count: number) => (count === 0 ? '-' : `${count} 投`);

// 使う豆の行の、プリセットの側。しおりと、選んでいるプリセット preset の投目の数（選んでいなければ「-」）を出し、押すとプリセットを選ぶ面が下から出る。locked は選び直せない間。
// beside は豆の右に並べるときで、左端に区切りの線を引き、幅の狭い画面ではしおりを省く。
export function PresetChooser({ preset, locked, beside, ...choice }: ChoosePreset & { preset: Pick<Preset, 'name' | 'country' | 'pours'> | null; locked: boolean; beside: boolean }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const narrow = width < theme.layout.narrowWidth;
  const gaps = narrow ? theme.beanRow.narrow : theme.beanRow.wide;
  return (
    <RowChoice label="プリセット" spoken={preset ? [preset.name, preset.country && countryOf(preset.country).label].filter(Boolean).join('、') : 'なし'}
      disabled={choice.busy} locked={locked} start={beside ? gaps.after : gaps.edge} end={gaps.edge} sheet={(state) => <PresetSheet {...state} {...choice} />}>
      {beside && (
        <Fade style={{ position: 'absolute', top: 0, bottom: 0, left: 0, justifyContent: 'center' }}>
          {!locked && <View style={{ width: theme.borderWidth.regular, height: theme.beanRow.rule, backgroundColor: theme.colors.tick }} />}
        </Fade>
      )}
      {!(beside && narrow) && <RowMark name="preset" tone="text" shown={!locked} style={{ marginRight: theme.space.inset }} />}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <AppText variant="label">{preset ? poursText(preset.pours.length) : '-'}</AppText>
      </View>
      <RowMark name="choose" shown={!locked} style={{ marginLeft: beside ? theme.space.none : 'auto', paddingLeft: theme.space.sm }} />
    </RowChoice>
  );
}

// プリセットを選ぶ面。先頭の「-」で外せる。行の鉛筆を押すと、面はそのままで中身がそのプリセットの欄に替わり、直すか消せる。
function PresetSheet({ open, onClose, presets, busy, onChoose, onChange }: ChoosePreset & { open: boolean; onClose: () => void }) {
  const form = usePresetForm();
  // editing は直しているプリセット。
  const [editing, setEditing] = useState<Preset | null>(null);
  const showList = () => setEditing(null);
  const leave = (then: () => void) => {
    if (busy) return;
    if (editing) form.leave(then);
    else then();
  };
  const close = () => leave(onClose);
  const edit = (preset: Preset) => {
    const { name, country, beanWeight, waterWeight, grind, waterTemp, pours } = preset;
    form.start({ name, country, beanWeight, waterWeight, grind, waterTemp, pours });
    setEditing(preset);
  };

  const save = ({ id }: Preset, input: PresetInput) => onChange(
    () => updatePreset(id, input),
    () => { succeeded('保存しました'); showList(); },
    ['保存できませんでした', '入力内容はそのままです。もう一度「確定」を押してください。'],
  );
  // 最後の 1 つを消すと、行のプリセットの側ごと外れ、この面はいまの見た目のまま下がって閉じる。
  const remove = ({ id, name }: Preset) => confirm({
    title: 'このプリセットを削除しますか？', message: `「${name}」を削除します。抽出の記録は残ります。元に戻すことはできません。`, action: '削除する',
    onConfirm: () => onChange(() => deletePreset(id), () => { if (presets.length > 1) showList(); }, ['削除できませんでした', 'もう一度削除してください。']),
  });

  return (
    <Sheet open={open} onClose={close} onClosed={showList}>
      <SheetPages next={editing && (
        <PresetForm form={form} others={presets.filter(({ id }) => id !== editing.id)} busy={busy} onSave={(input) => save(editing, input)}
          header={
            <Header title="プリセット" backLabel="プリセットの一覧に戻る" busy={busy} onBack={() => leave(showList)}>
              <IconButton icon="delete" label={`${editing.name}を削除`} busy={busy} onPress={() => remove(editing)} />
              <IconButton icon="close" label="閉じる" busy={busy} onPress={close} />
            </Header>
          } />
      )}>
        <OptionList title="プリセット" value={selectedPreset(presets)?.id.toString() ?? null} emptyLabel="なし" onClose={onClose}
          onChoose={(id) => { onChoose(id === null ? null : Number(id)); onClose(); }}
          options={presets.map((preset) => {
            const count = preset.pours.length;
            return {
              value: String(preset.id), title: preset.name, leading: <CountryMark country={preset.country} />,
              description: <RowFacts facts={[weightText(preset.beanWeight), weightText(preset.waterWeight), poursText(count)]} />,
              accessibilityLabel: [preset.name, preset.country && countryOf(preset.country).label, `${spokenWeights(preset)}、${count === 0 ? '投目なし' : `${count} 投`}`].filter(Boolean).join('。'),
              action: <IconButton inRow icon="edit" label={`${preset.name}を編集`} onPress={() => edit(preset)} />,
            };
          })} />
      </SheetPages>
    </Sheet>
  );
}
