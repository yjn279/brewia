import type { Gear } from '@/domain/types';
import { CellGroup } from './Cell';
import { SwitchRow } from './SwitchRow';

const rows: readonly { tool: keyof Gear; name: string; hint: string }[] = [
  { tool: 'grinder', name: 'ミル', hint: 'なければ、お店で「ペーパードリップ用に」と頼むと、挽いてもらえます。' },
  { tool: 'thermometer', name: '温度計か、温度を決められるケトル', hint: 'なければ、沸騰してから 1 分ほど待って注ぎます。' },
];

// 持っている道具の 2 つの行。切り替えで答える。
// hints は、持っていないときのやり方を名前の下に添えるか。添えた文は、切り替えの読み上げのヒントになる。
export function GearSwitches({ gear, onChange, hints = false }: { gear: Readonly<Gear>; onChange: (gear: Gear) => void; hints?: boolean }) {
  return (
    <CellGroup>
      {rows.map(({ tool, name, hint }) => (
        <SwitchRow key={tool} name={name} caption={hints ? hint : undefined} hint={hints ? hint : undefined} value={gear[tool]}
          onChange={(owned) => onChange({ ...gear, [tool]: owned })} />
      ))}
    </CellGroup>
  );
}
