import { Screen, ScreenHeader } from '@/components';

export default function TimerScreen() {
  return (
    <Screen edges={['top', 'left', 'right']}>
      <ScreenHeader title="タイマー" />
    </Screen>
  );
}
