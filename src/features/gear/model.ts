import type { PresetInput } from '@/domain/types';

/** 初回の案内で入れる、最初の一杯のプリセット。挽き目はミルによって違うので決めず、湯温は測れるときだけ決める。 */
export function firstPreset(thermometer: boolean): PresetInput {
  return {
    name: 'はじめの一杯', country: null, beanWeight: 10, waterWeight: 160, grind: null, waterTemp: thermometer ? 90 : null,
    pours: [{ start: 0, end: 10, water: 30 }, { start: 40, end: 60, water: 100 }, { start: 70, end: 90, water: 160 }],
  };
}
