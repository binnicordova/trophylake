import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getRepos, type BufferedEntry } from '../../data';
import { debugBridge, parseDebugCommand, type DebugCommand } from '../../debug';
import { useGameStore } from '../../state';
import { colors } from '../theme';

/**
 * Back to the lake. A deep-linked `/debug` can be the only route in the stack, where Android back
 * would leave Expo Go, so pop to `/` if it's below us and replace this screen with it if not.
 */
export function closeDebug() {
  router.dismissTo('/');
}

/**
 * Debug viewer + bridge endpoint. Shows the bridge snapshot and the analytics and crash buffers.
 * Deep-link query params run a command, e.g. `/debug?cmd=grant_coins&amount=500`.
 */
export function DebugScreen() {
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const coins = useGameStore((s) => s.coins); // re-render when coins change
  const hydrated = useGameStore((s) => s.hydrated);
  const [, setTick] = useState(0);
  const enabled = debugBridge.isEnabled();
  const paramsKey = JSON.stringify(params);

  useEffect(() => {
    useGameStore.getState().setScreen('debug');
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      closeDebug();
      return true;
    });
    return () => {
      clearInterval(id);
      back.remove();
    };
  }, []);

  // A cold-start deep link lands here before AsyncStorage answers, so wait for the save to load.
  useEffect(() => {
    if (!hydrated) return;
    const command = parseDebugCommand(JSON.parse(paramsKey) as Record<string, string>);
    if (command) debugBridge.run(command);
  }, [paramsKey, hydrated]);

  if (!enabled) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.h1}>Debug bridge is off</Text>
        <View style={styles.row}>
          <Btn label="Close" testID="debug-close" onPress={closeDebug} />
        </View>
      </View>
    );
  }

  const { analytics, crash, mode } = getRepos();
  const result = debugBridge.lastResult();
  const run = (cmd: DebugCommand) => {
    debugBridge.run(cmd);
    setTick((t) => t + 1);
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }}>
      <Text style={styles.h1}>Debug</Text>
      <Text testID="debug-state" style={styles.mono}>
        {JSON.stringify({ ...debugBridge.snapshot(), coins, repos: mode })}
      </Text>
      {result && (
        <Text testID="debug-result" style={styles.mono}>
          {result.ok ? 'ok' : `error: ${result.error}`}
        </Text>
      )}
      <View style={styles.row}>
        <Btn label="Close" testID="debug-close" onPress={closeDebug} />
        <Btn label="+100 coins" onPress={() => run({ type: 'grant_coins', amount: 100 })} />
        <Btn label="Force bite" onPress={() => run({ type: 'force_bite' })} />
        <Btn label="Seed: today" onPress={() => run({ type: 'set_date_seed', dateKey: null })} />
        <Btn
          label="Clear logs"
          onPress={() => {
            analytics.clear();
            crash.clear();
            setTick((t) => t + 1);
          }}
        />
      </View>
      <Log title="Analytics" entries={analytics.recent()} />
      <Log title="Crashes" entries={crash.recent()} />
    </ScrollView>
  );
}

function Log({ title, entries }: { title: string; entries: readonly BufferedEntry[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.h2}>
        {title} ({entries.length})
      </Text>
      {entries.slice(0, 50).map((e, i) => (
        <Text key={`${e.at}-${i}`} style={styles.mono}>
          {new Date(e.at).toISOString().slice(11, 19)} {e.name} {e.params ? JSON.stringify(e.params) : ''}
        </Text>
      ))}
    </View>
  );
}

function Btn({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" testID={testID} style={styles.btn} onPress={onPress}>
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fdf0d5', paddingHorizontal: 12 },
  h1: { fontSize: 22, fontWeight: '800', color: colors.ink, marginBottom: 8 },
  h2: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  mono: { fontFamily: 'monospace', fontSize: 11, color: colors.ink, marginBottom: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 },
  btn: { backgroundColor: '#3E8E41', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  btnText: { color: 'white', fontWeight: '700', fontSize: 12 },
  section: { marginTop: 12 },
});
