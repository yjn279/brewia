import type { BrewConditions, Gear } from './types';

export const ALL_GEAR: Readonly<Gear> = { grinder: true, thermometer: true };

// field の数字を決める道具を持っているか。豆量と湯量は、スケールで量れる。
export const hasTool = (gear: Gear, field: keyof BrewConditions) =>
  (field !== 'grind' || gear.grinder) && (field !== 'waterTemp' || gear.thermometer);
