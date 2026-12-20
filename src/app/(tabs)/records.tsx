import { Screen, ScreenHeader } from '@/components';

export default function RecordsScreen() {
  return (
    <Screen edges={['top', 'left', 'right']}>
      <ScreenHeader title="記録" />
    </Screen>
  );
}
