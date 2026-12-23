import type { NativeIntent } from 'expo-router';
import GuideStorage from 'expo-sqlite/kv-store';
import { listBeans, listBrews } from '@/db';
import { startsWithGuide } from '@/features/guide/done';

// 最初に開く画面を決める。決まるまでは起動の画像が出たままなので、案内から始めるときも、タイマーは見えない。
// データを読めないときはタイマーから始め、読めないことはタイマーの画面が示す。
export const redirectSystemPath: NonNullable<NativeIntent['redirectSystemPath']> = async ({ path, initial }) => {
  if (!initial) return path;
  try {
    return await startsWithGuide(GuideStorage, { listBeans, listBrews }) ? '/guide' : path;
  } catch (cause) {
    console.error('案内から始めるかを決められませんでした。', cause);
    return path;
  }
};
