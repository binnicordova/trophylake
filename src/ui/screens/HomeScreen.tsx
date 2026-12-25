import { StyleSheet, Text, View } from 'react-native';

// Placeholder home screen. The low-poly lake scene replaces it in a later PR.
export function HomeScreen() {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>Trophy Lake</Text>
      <Text style={styles.subtitle}>Cozy fishing, coming soon.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#CDEBF5' },
  title: { fontSize: 32, fontWeight: '800', color: '#1d3b2a' },
  subtitle: { fontSize: 16, color: '#1d3b2a', marginTop: 8 },
});
