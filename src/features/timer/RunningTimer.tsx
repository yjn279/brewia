import { useEffect } from 'react';
import { View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { StepLine } from '@/components';
import { spokenPour } from '@/features/records/model';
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
// 計測が進んでいる間は、注いでいる投目に印を出し、画面を消灯させない。
// 計測中に収まらなくなったら、本文を送っていちばん新しい投目を見せる（TimerScreen が Screen に指定する）。
export function RunningTimer({ pours, live, report }: { pours: Pour[]; live: boolean; report: (message: string, cause: unknown) => void }) {
  return (
    <View>
      {live && <KeepAwake report={report} />}
      {pours.map((pour, index) => (
        <StepLine key={index} number={index + 1} start={pour.start} end={pour.end} water={pour.water} live={pour.end === null && live}
          label={`${index + 1} 投目`} value={spokenPour(pour)} />
      ))}
    </View>
  );
}
