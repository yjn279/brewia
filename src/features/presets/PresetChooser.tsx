import { useState } from 'react';
import { Keyboard } from 'react-native';
import { AppText, ChoiceCell, CountryFlag, CountryMark, Header, IconButton, OptionList, RowFacts, Sheet, SheetPages } from '@/components';
import { spokenWeights, weightText } from '@/components/conditions';
import { confirm, inform } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { shareLink } from '@/components/share';
import { deletePreset, updatePreset } from '@/db';
import { countryOf } from '@/domain/choices';
import type { Preset, PresetInput } from '@/domain/types';
import { selectedPreset } from '@/logic/defaults';
import { checkPreset } from './model';
import { PresetForm, usePresetForm } from './PresetForm';
import { isShareableName, recipeUrl } from './recipe';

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
    <ChoiceCell inline label="プリセット" name="プリセット" spoken={preset ? [preset.name, preset.country && countryOf(preset.country).label].filter(Boolean).join('、') : 'なし'}
      disabled={choice.busy} locked={locked} sheet={(state) => <PresetSheet {...state} {...choice} />}>
      {preset?.country && <CountryFlag country={preset.country} />}
      <AppText variant="label" oneLine name maxLines={2}>{preset?.name ?? '-'}</AppText>
    </ChoiceCell>
  );
}

// プリセットを選ぶ面。先頭の「-」で外せる。行の鉛筆を押すと、面はそのままで中身がそのプリセットの欄に替わり、直すか、共有するか、消せる。
function PresetSheet({ open, onClose, presets, busy, onChoose, onChange }: ChoosePreset & { open: boolean; onClose: () => void }) {
  const form = usePresetForm();
  // editing は直しているプリセット。
  const [editing, setEditing] = useState<Preset | null>(null);
  const others = presets.filter(({ id }) => id !== editing?.id);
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
  // いま欄にある内容（書きかけを含む）を、レシピのリンクで送る。
  const share = () => {
    Keyboard.dismiss();
    const url = recipeUrl(form.values);
    if (url === null) inform('このプリセットは共有できません', '条件と投目がどちらも空のものと、投目が 30 を超えるものは送れません。');
    else void shareLink(url);
  };
  // 最後の 1 つを消すと、プリセットの面ごと外れ、この面はいまの見た目のまま下がって閉じる。
  const remove = ({ id, name }: Preset) => confirm({
    title: 'このプリセットを削除しますか？', message: `「${name}」を削除します。抽出の記録は残ります。元に戻すことはできません。`, action: '削除する',
    onConfirm: () => onChange(() => deletePreset(id), () => { if (presets.length > 1) showList(); }, ['削除できませんでした', 'もう一度削除してください。']),
  });

  return (
    <Sheet open={open} onClose={close} onClosed={showList}>
      <SheetPages next={editing && (
        <PresetForm form={form} others={others} busy={busy} onSave={(input) => save(editing, input)} onDelete={() => remove(editing)}
          header={
            <Header title="プリセット" backLabel="プリセットの一覧に戻る" busy={busy} onBack={() => leave(showList)}>
              <IconButton icon="share" label={`${editing.name}を共有`} busy={busy} disabled={!checkPreset(form.values, others).valid || !isShareableName(form.values.name)} onPress={share} />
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
