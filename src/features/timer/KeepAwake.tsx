import { useEffect } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { failed } from '@/components/dialog';

const AWAKE_TAG = 'brewia-timer';

// 置かれている間、画面を消灯させない。
export function KeepAwake() {
  useEffect(() => {
    const activation = activateKeepAwakeAsync(AWAKE_TAG);
    void activation.catch((cause: unknown) => failed('画面の消灯を防止できませんでした', '計測は続いています。画面が消えても、時間は合っています。', cause));
    return () => {
      void activation.then(() => deactivateKeepAwake(AWAKE_TAG), () => deactivateKeepAwake(AWAKE_TAG))
        .catch((cause: unknown) => failed('画面の消灯の防止を解除できませんでした', 'アプリを開き直してください。', cause));
    };
  }, []);
  return null;
}
