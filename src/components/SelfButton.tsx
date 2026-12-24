import { router } from 'expo-router';
import { SELF_ID } from '@/domain/people';
import { IconButton } from './Icon';

// 自分の画面への入口。3 つのタブの上端の右端に置き、ほかのアイコンはその左に並べる。
export function SelfButton() {
  return <IconButton icon="self" label="自分と一緒に飲む人" onPress={() => router.push({ pathname: '/people/[id]', params: { id: SELF_ID } })} />;
}
