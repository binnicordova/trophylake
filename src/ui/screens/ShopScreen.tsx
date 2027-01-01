import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { resolveEconomy } from '../../config/economy';
import { getRepos } from '../../data';
import { purchases, useGameStore } from '../../state';
import { TAB_BAR_HEIGHT } from '../components/TabBar';
import { useFakeDoor } from '../offers/FakeDoorSheet';
import { logStarterViewed, logSupportTapped, logSupportViewed, offerSession, purchaseMessage, RESTORE_COPY, STARTER_COPY, SUPPORT_COPY, tapStarter } from '../offers/offers';
import { StarterOfferCard } from '../offers/StarterOfferCard';
import { useStarterOffer } from '../offers/useStarterOffer';
import { gearButtonLabel, gearRows } from '../shop/shopModel';
import { colors } from '../theme';

const GEAR_NOTE = "Earned with coins only. Gear is evened out in Today's Lake.";

// The Shop tab (design §4 screen 10): the Tackle Box Starter pinned at the top with the BEST VALUE
// ribbon once `first_session_complete` has fired, coin-priced gear, then "Support us (coming soon)".
// The starter is a real Google Play purchase (v1.0.1, expo-iap) with a Restore button under it; on
// the stub repos it still opens the fake door. "Support us" stays a fake door.
export function ShopScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const coins = useGameStore((s) => s.coins);
  const gear = useGameStore((s) => s.gear);
  const starter = useStarterOffer();
  const fakeDoor = useFakeDoor();
  const rows = useMemo(() => gearRows(gear, coins, resolveEconomy()), [gear, coins]);
  const showStarter = starter.visible;
  const [restoring, setRestoring] = useState(false);
  // Restore calls the store, so it shows only where purchases are open and switched on.
  const canRestore = purchases.storeCallsAllowed;

  useEffect(() => {
    if (focused) useGameStore.getState().setScreen('shop');
  }, [focused]);

  // Views are logged once per app session per card (the 40 events a day budget).
  useEffect(() => {
    if (!focused) return;
    const { analytics } = getRepos();
    if (showStarter && offerSession.claim('starter_viewed:shop')) logStarterViewed(analytics, 'shop', starter.variant, starter.hoursLeft);
    if (offerSession.claim('support_viewed:shop')) logSupportViewed(analytics);
  }, [focused, showStarter, starter.variant, starter.hoursLeft]);

  const onGetStarter = async () => {
    const outcome = await tapStarter({ ...getRepos(), purchases }, 'shop', starter.variant);
    if (outcome?.status === 'fake_door') fakeDoor.open('starter_v1', 'shop');
    const message = purchaseMessage(outcome);
    if (message) Alert.alert(STARTER_COPY.title, message);
  };
  const onRestore = async () => {
    if (restoring) return;
    setRestoring(true);
    try {
      const r = await purchases.restore('button');
      Alert.alert(RESTORE_COPY.button, !r.ok ? RESTORE_COPY.failed : r.granted.length > 0 ? RESTORE_COPY.restored(r.granted.length) : RESTORE_COPY.nothing);
    } finally {
      setRestoring(false);
    }
  };
  const onSupport = () => {
    logSupportTapped(getRepos().analytics);
    fakeDoor.open('support_us', 'shop');
  };

  return (
    // The top inset pads the root, not the scroll content, so scrolled rows are clipped below the
    // status bar instead of sliding under the clock (AIN-187).
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: 16, paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24 }]} testID="shop-screen">
        <View style={styles.header}>
          <Text style={styles.h1}>Shop</Text>
          <Text style={styles.coins} testID="shop-coins">
            🪙 {coins} coins
          </Text>
        </View>

        {showStarter && <StarterOfferCard priceLabel={starter.priceLabel ?? ''} hoursLeft={starter.hoursLeft} ribbon onGet={() => void onGetStarter()} />}
        {starter.owned && (
          <Text style={styles.owned} testID="starter-owned">
            {RESTORE_COPY.owned(STARTER_COPY.title)}
          </Text>
        )}
        {canRestore && (
          <Pressable
            onPress={() => void onRestore()}
            disabled={restoring}
            style={[styles.restore, restoring && styles.dim]}
            accessibilityRole="button"
            accessibilityState={{ disabled: restoring, busy: restoring }}
            testID="restore-purchases"
          >
            <Text style={styles.restoreText}>{restoring ? RESTORE_COPY.busy : RESTORE_COPY.button}</Text>
          </Pressable>
        )}

        <Text style={styles.h2}>Gear</Text>
        <Text style={styles.note}>{GEAR_NOTE}</Text>
        {rows.map((row) => (
          <View key={row.slot} style={styles.gearRow} testID={`gear-${row.slot}`}>
            <View style={styles.gearText}>
              <Text style={styles.gearName}>
                {row.name} · Tier {row.tier} of {row.tiers}
              </Text>
              <Text style={styles.gearEffect}>{row.effect}</Text>
            </View>
            <Pressable
              onPress={() => useGameStore.getState().buyGear(row.slot)}
              disabled={!row.affordable}
              style={[styles.buy, !row.affordable && styles.dim]}
              accessibilityRole="button"
              accessibilityState={{ disabled: !row.affordable }}
              testID={`gear-buy-${row.slot}`}
            >
              <Text style={styles.buyText}>{gearButtonLabel(row)}</Text>
            </Pressable>
          </View>
        ))}

        <Pressable style={styles.support} onPress={onSupport} accessibilityRole="button" testID="support-offer">
          <Text style={styles.supportTitle}>{SUPPORT_COPY.title}</Text>
          <Text style={styles.supportBody}>{SUPPORT_COPY.body}</Text>
        </Pressable>
      </ScrollView>
      {fakeDoor.element}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  content: { paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  h1: { fontSize: 28, fontWeight: '800', color: colors.ink },
  coins: { fontSize: 18, fontWeight: '800', color: colors.ink },
  h2: { marginTop: 24, fontSize: 22, fontWeight: '800', color: colors.ink },
  note: { marginTop: 2, marginBottom: 8, fontSize: 14, color: colors.inkMuted },
  gearRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  gearText: { flex: 1, paddingRight: 12 },
  gearName: { fontSize: 16, fontWeight: '800', color: colors.ink },
  gearEffect: { marginTop: 2, fontSize: 14, color: colors.inkMuted },
  buy: { minHeight: 48, minWidth: 112, paddingHorizontal: 14, borderRadius: 24, backgroundColor: colors.coin, alignItems: 'center', justifyContent: 'center' },
  buyText: { fontSize: 16, fontWeight: '800', color: colors.ink },
  dim: { opacity: 0.45 },
  owned: { marginTop: 16, fontSize: 16, fontWeight: '800', color: colors.lake },
  restore: { marginTop: 8, minHeight: 48, alignSelf: 'flex-start', paddingHorizontal: 4, justifyContent: 'center' },
  restoreText: { fontSize: 16, fontWeight: '800', color: colors.lake, textDecorationLine: 'underline' },
  support: { marginTop: 24, padding: 16, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.line, backgroundColor: colors.paperSunk },
  supportTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  supportBody: { marginTop: 4, fontSize: 14, lineHeight: 19, color: colors.inkMuted },
});
