import type { Gear } from '@/domain/types';
import { CellGroup } from './Cell';
import { SwitchRow } from './SwitchRow';

// hint は、持っていないときのやり方。
const rows: readonly { tool: keyof Gear; name: string; hint: string }[] = [
  { tool: 'grinder', name: 'ミル', hint: 'なければ、お店で「ペーパードリップ用に」と頼むと、挽いてもらえます。' },
  { tool: 'thermometer', name: '温度計か、温度を決められるケトル', hint: 'なければ、沸騰してから 1 分ほど待って注ぎます。' },
];

// 持っている道具の 2 つの行。hints なら、持っていないときのやり方を、オンでもオフでも名前の下に出す。
export function GearSwitches({ gear, hints = false, onChange }: { gear: Gear; hints?: boolean; onChange: (gear: Gear) => void }) {
  return (
    <CellGroup>
      {rows.map(({ tool, name, hint }) => (
        <SwitchRow key={tool} name={name} hint={hints ? hint : undefined} value={gear[tool]} onChange={(owned) => onChange({ ...gear, [tool]: owned })} />
      ))}
    </CellGroup>
  );
}
