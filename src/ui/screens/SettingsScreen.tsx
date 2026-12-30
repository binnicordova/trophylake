import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getRepos } from '../../data';
import { useGameStore } from '../../state';
import { PRIVACY_POLICY_URL } from '../settings/links';
import { colors } from '../theme';

/** Back to the lake; `dismissTo` also works when a deep link made this the only route. */
function closeSettings() {
  router.dismissTo('/');
}

/** Opens the policy in the system browser (not in-app), so it works offline-tolerantly and in Expo Go. */
function openPrivacyPolicy() {
  Linking.openURL(PRIVACY_POLICY_URL).catch((e: unknown) => getRepos().crash.recordError(e, { during: 'open_privacy_policy' }));
}

export function SettingsScreen() {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    useGameStore.getState().setScreen('settings');
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSettings();
      return true;
    });
    return () => back.remove();
  }, []);

  const version = Constants.expoConfig?.version ?? '';

  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]} testID="settings-screen">
      <View style={styles.header}>
        <Text style={styles.h1}>Settings</Text>
        <Pressable onPress={closeSettings} accessibilityRole="button" accessibilityLabel="Close settings" style={styles.close} testID="settings-close">
          <Text style={styles.closeText}>Done</Text>
        </Pressable>
      </View>

      <Pressable onPress={openPrivacyPolicy} accessibilityRole="link" style={styles.row} testID="settings-privacy">
        <Text style={styles.rowText}>Privacy policy</Text>
        <Text style={styles.chevron}>›</Text>
      </Pressable>

      {version !== '' && <Text style={styles.version}>Trophy Lake {version}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper, paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  h1: { fontSize: 28, fontWeight: '800', color: colors.ink },
  close: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'flex-end' },
  closeText: { fontSize: 16, fontWeight: '800', color: colors.lake },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.paperSunk, borderRadius: 14, paddingHorizontal: 16 },
  rowText: { fontSize: 17, fontWeight: '700', color: colors.ink },
  chevron: { fontSize: 24, fontWeight: '700', color: colors.inkMuted },
  version: { marginTop: 24, fontSize: 13, color: colors.inkMuted, textAlign: 'center' },
});
