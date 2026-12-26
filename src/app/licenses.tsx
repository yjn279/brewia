import { SectionList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Frame, Header } from '@/components';
import { useTheme } from '@/theme';

// アプリに入っている部品の著作権表示。names は同じ文の部品の名前、data は文の段落。metro.config.js が、バンドルを作るたびに中身を入れる。
declare const __LICENSES__: { names: string[]; data: string[] }[];

// ライセンスの画面。長いので、見えている所の近くだけを描く。
export default function LicensesScreen() {
  const { space, maxFontScale } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <Frame header={<Header title="ライセンス" onBack={() => router.back()} />}>
      <SectionList
        sections={__LICENSES__}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: space.edge, paddingBottom: space.lg + bottom }}
        renderSectionHeader={({ section }) => (
          <AppText variant="label" maxScale={maxFontScale.caption} accessibilityRole="header" accessibilityLanguage="en-US" style={{ marginTop: section === __LICENSES__[0] ? space.none : space.xl }}>
            {section.names.join('、')}
          </AppText>
        )}
        renderItem={({ item }) => <AppText variant="caption" tone="textMuted" accessibilityLanguage="en-US" style={{ marginTop: space.sm }}>{item}</AppText>}
      />
    </Frame>
  );
}
