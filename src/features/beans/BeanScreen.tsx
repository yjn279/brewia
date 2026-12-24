import { router, Stack } from 'expo-router';
import { Header, HeaderTip, IconButton, useConfirmDiscard } from '@/components';
import { confirm, failed } from '@/components/dialog';
import { deleteBean } from '@/db';
import type { Bean } from '@/domain/types';
import { BeanForm, useBeanForm } from './BeanForm';
import { PhotoButton } from './PhotoButton';

// 豆のタブから開く、豆の登録と編集の画面。「確定」か削除を終えると、豆の一覧に戻る。
export function BeanScreen({ bean }: { bean?: Bean }) {
  const form = useBeanForm(bean);
  const { busy, begin, end } = form;
  const allowLeave = useConfirmDiscard(form.changed);
  const leave = () => { allowLeave(); router.back(); };

  async function remove(target: Bean) {
    if (!begin()) return;
    try {
      await deleteBean(target.id);
    } catch (error) {
      failed('削除できませんでした', 'もう一度削除してください。', error);
      end();
      return;
    }
    leave();
  }

  const confirmDelete = (target: Bean) => confirm({
    title: 'この豆を削除しますか？',
    message: `「${target.name}」を削除します。この豆の抽出の記録は豆なしで残ります。元に戻すことはできません。`,
    action: '削除する',
    onConfirm: () => { void remove(target); },
  });

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <BeanForm form={form} onSaved={leave} header={<>
        <Header title={bean ? '豆' : '新しい豆'} busy={busy} onBack={() => router.back()}>
          <PhotoButton form={form} />
          {bean && <IconButton icon="delete" label="この豆を削除" busy={busy} onPress={() => confirmDelete(bean)} />}
        </Header>
        <HeaderTip id={bean ? null : 'photo'} place={0} />
      </>} />
    </>
  );
}
