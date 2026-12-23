import { Alert, Keyboard } from 'react-native';
import { router, Stack } from 'expo-router';
import { BackBar, IconButton, useConfirmDiscard } from '@/components';
import { deleteBean } from '@/db';
import type { Bean } from '@/domain/types';
import { useTheme } from '@/theme';
import { BeanForm, useBeanForm } from './BeanForm';

// 豆のタブから開く、豆の登録と編集の画面。保存か削除を終えると、豆の一覧に戻る。
export function BeanScreen({ bean }: { bean?: Bean }) {
  const theme = useTheme();
  const form = useBeanForm(bean);
  const { busy, begin, end } = form;
  const allowLeave = useConfirmDiscard(form.changed);
  const leave = () => { allowLeave(); router.back(); };

  async function remove(target: Bean) {
    if (!begin('delete')) return;
    try {
      await deleteBean(target.id);
    } catch (error) {
      console.error('豆の削除に失敗しました', error);
      Alert.alert('削除できませんでした', 'もう一度削除してください。', [{ text: '閉じる' }]);
      end();
      return;
    }
    leave();
  }

  function confirmDelete(target: Bean) {
    Keyboard.dismiss();
    Alert.alert(
      'この豆を削除しますか？',
      `「${target.name}」を削除します。この豆の抽出の記録は豆なしで残ります。元に戻すことはできません。`,
      [
        { text: 'キャンセル', style: 'cancel' },
        { text: '削除する', style: 'destructive', onPress: () => { void remove(target); } },
      ],
      { userInterfaceStyle: theme.scheme },
    );
  }

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <BeanForm form={form} onSaved={leave} header={
        <BackBar disabled={busy} onBack={() => router.back()} action={bean && <IconButton icon="delete" label="この豆を削除" disabled={busy} onPress={() => confirmDelete(bean)} />} />
      } />
    </>
  );
}
