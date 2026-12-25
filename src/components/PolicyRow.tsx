import { Linking } from 'react-native';
import storeJson from '../../store.config.json';
import { failed } from './dialog';
import { ListRow } from './ListRow';

// 「プライバシーポリシー」の行。App Store に出すものと同じページを、ブラウザで開く。
export function PolicyRow() {
  const open = () => {
    Linking.openURL(storeJson.apple.info.ja.privacyPolicyUrl).catch((cause: unknown) => failed('プライバシーポリシーを開けませんでした', 'もう一度押してください。', cause));
  };
  return <ListRow title="プライバシーポリシー" accessibilityHint="ブラウザで開きます" onPress={open} />;
}
