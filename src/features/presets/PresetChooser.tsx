import { useState } from 'react';
import { AppText, ChoiceCell, CountryFlag, CountryMark, Header, IconButton, OptionList, RowFacts, Sheet, SheetPages } from '@/components';
import { spokenWeights, weightText } from '@/components/conditions';
import { confirm } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { deletePreset, updatePreset } from '@/db';
import { countryOf } from '@/domain/choices';
import type { Preset, PresetInput } from '@/domain/types';
import { selectedPreset } from '@/logic/defaults';
import { PresetForm, usePresetForm } from './PresetForm';

type ChoosePreset = {
  presets: Preset[];
  busy: boolean;
  // null は、どれも選ばないこと。
  onChoose: (id: number | null) => void;
  // write でプリセットを書き換え、一覧がその内容になったら done を行う。できなければ failure を知らせ、書きかけを残す。
  onChange: (write: () => Promise<void>, done: () => void, failure: [title: string, message: string]) => void;
};

// プリセットの面。生産国の国旗と、選んでいるプリセット preset の名前（なければ「-」）を出し、押すとプリセットを選ぶ面が下から出る。locked は選び直せない間。
export function PresetChooser({ preset, locked, ...choice }: ChoosePreset & { preset: Pick<Preset, 'name' | 'country'> | null; locked: boolean }) {
  return (
    <ChoiceCell label="プリセット" name="プリセット" spoken={preset ? [preset.name, preset.country && countryOf(preset.country).label].filter(Boolean).join('、') : 'なし'}
      disabled={choice.busy} locked={locked} sheet={(state) => <PresetSheet {...state} {...choice} />}>
      {preset?.country && <CountryFlag country={preset.country} />}
      <AppText variant="label" name numberOfLines={1} maxLines={2}>{preset?.name ?? '-'}</AppText>
    </ChoiceCell>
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
  // 最後の 1 つを消すと、プリセットの面ごと外れ、この面はいまの見た目のまま下がって閉じる。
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
              description: <RowFacts facts={[weightText(preset.beanWeight), weightText(preset.waterWeight), count === 0 ? '-' : `${count} 投`]} />,
              accessibilityLabel: [preset.name, preset.country && countryOf(preset.country).label, `${spokenWeights(preset)}、${count === 0 ? '投目なし' : `${count} 投`}`].filter(Boolean).join('。'),
              action: <IconButton inRow icon="edit" label={`${preset.name}を編集`} onPress={() => edit(preset)} />,
            };
          })} />
      </SheetPages>
    </Sheet>
  );
}
