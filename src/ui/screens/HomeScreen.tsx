import { Link } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { debugBridge } from '../../debug';
import { useGameStore } from '../../state';

// Placeholder home screen. The low-poly lake scene replaces it in the next PR.
export function HomeScreen() {
  const coins = useGameStore((s) => s.coins);

  useEffect(() => {
    useGameStore.getState().setScreen('home');
  }, []);

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Trophy Lake</Text>
      <Text style={styles.subtitle}>Cozy fishing, coming soon.</Text>
      <Text testID="home-coins" style={styles.subtitle}>
        {coins} coins
      </Text>
      {debugBridge.isEnabled() && (
        <Link href="/debug" style={styles.debug}>
          Debug
        </Link>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#CDEBF5' },
  title: { fontSize: 32, fontWeight: '800', color: '#1d3b2a' },
  subtitle: { fontSize: 16, color: '#1d3b2a', marginTop: 8 },
  debug: { marginTop: 24, fontSize: 14, color: '#8D5A3B', textDecorationLine: 'underline' },
});
