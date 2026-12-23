import { useEffect } from 'react';
import { View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { PourList } from '@/components';
import { pourForms } from '@/components/conditions';
import type { Pour } from '@/domain/types';

const AWAKE_TAG = 'brewia-timer';

function KeepAwake({ report }: { report: (message: string, cause: unknown) => void }) {
  useEffect(() => {
    const activation = activateKeepAwakeAsync(AWAKE_TAG);
    void activation.catch((cause: unknown) => report('画面の消灯を防止できませんでした。', cause));
    return () => {
      void activation.then(() => deactivateKeepAwake(AWAKE_TAG), () => deactivateKeepAwake(AWAKE_TAG))
        .catch((cause: unknown) => report('画面の消灯防止を解除できませんでした。', cause));
    };
  }, [report]);
  return null;
}

// 計測中と味わいの状態で、条件の下に出る投目の並び（1 投目から順に上から下へ）。live は計測が進んでいるか（終了を押す前）。
// 記録の画面と同じ投目の並びの読むだけの形で描く。計測が進んでいる間は、注いでいる投目に印を出し、画面を消灯させない。
export function RunningTimer({ pours, live, report }: { pours: Pour[]; live: boolean; report: (message: string, cause: unknown) => void }) {
  return (
    <View>
      {live && <KeepAwake report={report} />}
      <PourList pours={pourForms(pours)} live={live} />
    </View>
  );
}
