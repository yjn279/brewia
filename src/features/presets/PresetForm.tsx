import { useState, type ReactNode } from 'react';
import { Keyboard, View } from 'react-native';
import { Button, ConditionCells, confirmDiscard, Header, IconButton, PourTable, Screen, Sheet, TextField } from '@/components';
import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { finishTip } from '@/components/tips';
import { createPreset, listPresets } from '@/db';
import type { Bean, BrewConditions, Pour, Preset, PresetInput } from '@/domain/types';
import { EMPTY_CONDITIONS } from '@/logic/defaults';
import { useTheme } from '@/theme';
import { checkPreset, presetFrom } from './model';

const EMPTY: PresetInput = { name: '', country: null, ...EMPTY_CONDITIONS, pours: [] };

// プリセットの登録と書き直しの書きかけ。start は書き始める値を入れる。leave は、書きかけがあれば捨ててよいかを確かめてから then を行う。
export function usePresetForm() {
  const [initial, setInitial] = useState(EMPTY);
  const [values, setValues] = useState(EMPTY);
  const changed = JSON.stringify(values) !== JSON.stringify(initial);
  const start = (next: PresetInput) => { setInitial(next); setValues(next); };
  const leave = (then: () => void) => {
    Keyboard.dismiss();
    if (changed) confirmDiscard(then);
    else then();
  };
  return { values, setValues, changed, start, leave };
}

// 登録と直す面の中身。名前、条件、投目（あれば）を並べ、「確定」で onSave に渡す。数字は記録の画面と同じ部品。
// adding は登録で、「確定」を初めから出す。onDelete があれば、欄の下に削除のボタンを置く。others はほかのプリセットで、同じ名前は付けられない。
export function PresetForm({ form, others, adding = false, busy, header, onSave, onDelete }: {
  form: ReturnType<typeof usePresetForm>; others: readonly Preset[]; adding?: boolean; busy: boolean; header: ReactNode; onSave: (input: PresetInput) => void; onDelete?: () => void;
}) {
  const theme = useTheme();
  const { values, setValues, changed } = form;
  const { valid, nameIssue, issue } = checkPreset(values, others);
  const idle = !adding && !changed;
  const change = (part: Partial<PresetInput>) => setValues((current) => ({ ...current, ...part }));
  return (
    <Screen header={header} footerIdle={idle} footer={
      <Button label="確定" busy={busy} disabled={idle || !valid} onPress={() => { Keyboard.dismiss(); onSave(values); }} />
    }>
      <View style={{ gap: theme.space.xl }}>
        <View style={{ gap: theme.space.gap }}>
          <TextField label="名前" accessibilityHint="必須" required value={values.name} onChangeText={(name) => change({ name })} returnKeyType="done" error={nameIssue ?? undefined} editable={!busy} />
          <ConditionCells conditions={values} onChange={(field, value) => change({ [field]: value })} disabled={busy} />
          {values.pours.length > 0 && (
            <PourTable pours={values.pours} waterWeight={values.waterWeight} issue={issue} disabled={busy}
              onChange={(index, field, value) => setValues((current) => ({ ...current, pours: current.pours.map((pour, at) => (at === index ? { ...pour, [field]: value } : pour)) }))} />
          )}
        </View>
        {onDelete && <Button label="このプリセットを削除" tone="danger" size="small" busy={busy} onPress={onDelete} style={{ alignSelf: 'center' }} />}
      </View>
    </Screen>
  );
}

// 記録の画面と味わいの画面の上端のしおりと、押すと下から出る登録の面。画面の条件と投目（書きかけを含む recipe）から書き始め、その書きかけには触れない。
// 名前の初めの値と「同じ名前」の確認には、押したときに読んだプリセットを使う。onAdded は登録したあとに画面の側で読み直すとき。
export function NewPreset({ recipe, bean, busy: outerBusy, onAdded }: {
  recipe: BrewConditions & { pours: Pour[] }; bean: Bean | null; busy: boolean; onAdded?: () => void;
}) {
  const form = usePresetForm();
  const [presets, setPresets] = useState<Preset[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) form.leave(() => setOpen(false)); };

  async function start() {
    if (busy) return;
    Keyboard.dismiss();
    finishTip('savePreset');
    setBusy(true);
    try {
      const saved = await listPresets();
      setPresets(saved);
      form.start(presetFrom(recipe, bean, saved));
      setOpen(true);
    } catch (cause) {
      failed('プリセットを読み込めませんでした', 'もう一度しおりを押してください。', cause);
    } finally {
      setBusy(false);
    }
  }

  async function save(input: PresetInput) {
    if (busy) return;
    setBusy(true);
    try {
      await createPreset(input);
    } catch (cause) {
      failed('プリセットに登録できませんでした', '入力内容はそのままです。もう一度「確定」を押してください。', cause);
      return;
    } finally {
      setBusy(false);
    }
    succeeded('プリセットに登録しました');
    setOpen(false);
    onAdded?.();
  }

  return (
    <>
      <IconButton icon="preset" label="プリセットに登録" busy={outerBusy} onPress={() => { void start(); }} />
      <Sheet open={open} onClose={close}>
        <PresetForm adding form={form} others={presets} busy={busy} onSave={(input) => { void save(input); }}
          header={<Header title="新しいプリセット"><IconButton icon="close" label="閉じる" busy={busy} onPress={close} /></Header>} />
      </Sheet>
    </>
  );
}
