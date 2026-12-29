import { router } from 'expo-router';
import { Header, HeaderTip, IconButton, useConfirmDiscard } from '@/components';
import { useHoldImport } from '@/components/imports';
import type { Bean } from '@/domain/types';
import { BeanForm, confirmDeleteBean, useBeanForm } from './BeanForm';
import { PhotoButton } from './PhotoButton';

// 豆のタブから開く、豆の登録と編集の画面。「確定」か削除を終えると、豆の一覧に戻る。
export function BeanScreen({ bean }: { bean?: Bean }) {
  const form = useBeanForm(bean);
  const { busy } = form;
  const allowLeave = useConfirmDiscard(form.changed);
  const leave = () => { allowLeave(); router.back(); };
  useHoldImport(true);

  return (
    <BeanForm form={form} onSaved={leave} header={<>
      <Header title={bean ? '豆' : '新しい豆'} busy={busy} onBack={() => router.back()}>
        <PhotoButton form={form} />
        {bean && <IconButton icon="delete" label="この豆を削除" busy={busy} onPress={() => confirmDeleteBean(form, bean, leave)} />}
      </Header>
      <HeaderTip id={bean ? null : 'photo'} place={0} />
    </>} />
  );
}
