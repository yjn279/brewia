import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { AppText, Badge, Button, EmptyState, Screen, ScreenHeader } from '@/components';
import { listBeans, listBrews } from '@/db';
import { useTheme } from '@/theme';
import { recordEntries, type RecordEntry } from './model';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; entries: RecordEntry[] };

export default function RecordsScreen() {
  const [attempt, setAttempt] = useState(0);
  return <RecordsList key={attempt} onRetry={() => setAttempt((value) => value + 1)} />;
}

function RecordsList({ onRetry }: { onRetry: () => void }) {
  const theme = useTheme();
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useFocusEffect(useCallback(() => {
    let active = true;
    setState({ status: 'loading' });
    async function load() {
      try {
        const [brews, beans] = await Promise.all([listBrews(), listBeans()]);
        const entries = recordEntries(brews, beans);
        if (active) setState({ status: 'ready', entries });
      } catch (cause) {
        console.error('記録の一覧を読み込めませんでした。', cause);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, []));

  return (
    <Screen edges={['top', 'left', 'right']}>
      <ScreenHeader title="記録" />
      {state.status === 'loading' && <AppText tone="textMuted">読み込み中…</AppText>}
      {state.status === 'error' && <>
        <AppText tone="danger" accessibilityRole="alert">記録を読み込めませんでした。もう一度読み込んでください。</AppText>
        <Button label="もう一度読み込む" variant="secondary" onPress={onRetry} />
      </>}
      {state.status === 'ready' && (state.entries.length === 0 ? (
        <EmptyState title="淹れた一杯が、ここに残ります" description={'タイマーで淹れて保存すると、\nここに記録が残ります。\n味わいはあとから 1 タップで。'} action={{ label: 'タイマーで淹れる', onPress: () => router.navigate('/(tabs)') }} />
      ) : (
        <View>
          {state.entries.map(({ brew, bean, date, summary, taste }) => (
            <Pressable
              key={brew.id}
              accessibilityRole="button"
              accessibilityLanguage="ja-JP"
              accessibilityLabel={`${date}。${bean.name}。${bean.roaster}。${summary}。${taste}`}
              accessibilityHint="抽出の詳細を開き、味わいを記録できます"
              onPress={() => router.push({ pathname: '/records/[id]', params: { id: brew.id } })}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', gap: theme.space.md, paddingVertical: theme.space.lg,
                borderBottomWidth: theme.borderWidth.regular, borderBottomColor: theme.colors.divider,
                opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
              })}
            >
              <View style={{ flex: 1, gap: theme.space.xs }}>
                <AppText variant="caption" tone="textMuted">{date}</AppText>
                <AppText variant="label" numberOfLines={2}>{bean.name}</AppText>
                <AppText variant="caption" tone="textMuted">{summary}</AppText>
                <View style={{ paddingTop: theme.space.xs }}>
                  <Badge label={taste} tone={brew.taste === null ? 'warning' : 'accent'} />
                </View>
              </View>
              <SymbolView name="chevron.right" tintColor={theme.colors.textMuted} size={theme.size.chevron} weight="semibold" />
            </Pressable>
          ))}
        </View>
      ))}
    </Screen>
  );
}
