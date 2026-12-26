import { useState } from 'react';
import { CountryMark, Header, IconButton, OptionList, RowFacts, Sheet, SheetPages } from '@/components';
import { spokenWeights, weightText } from '@/components/conditions';
import { confirm } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { deletePreset, updatePreset } from '@/db';
import { countryOf } from '@/domain/choices';
import type { Preset, PresetInput } from '@/domain/types';
import { selectedPreset } from '@/logic/defaults';
import { PresetForm, usePresetForm } from './PresetForm';

type PresetSheetProps = {
  open: boolean;
  onClose: () => void;
  presets: Preset[];
  busy: boolean;
  // null は、どれも選ばないこと。
  onChoose: (id: number | null) => void;
  // write でプリセットを書き換え、一覧がその内容になったら done を行う。できなければ failure を知らせ、書きかけを残す。
  onChange: (write: () => Promise<void>, done: () => void, failure: [title: string, message: string]) => void;
};

// プリセットを選ぶ面。先頭の「-」で外せる。行の鉛筆を押すと、面はそのままで中身がそのプリセットの欄に替わり、直すか消せる。
export function PresetSheet({ open, onClose, presets, busy, onChoose, onChange }: PresetSheetProps) {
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
  const remove = ({ id, name }: Preset) => confirm({
    title: 'このプリセットを削除しますか？', message: `「${name}」を削除します。抽出の記録は残ります。元に戻すことはできません。`, action: '削除する',
    onConfirm: () => onChange(() => deletePreset(id), presets.length === 1 ? onClose : showList, ['削除できませんでした', 'もう一度削除してください。']),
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
