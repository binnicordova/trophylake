import { router } from 'expo-router';
import { useEffect, useId, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SEASON_1 } from '../../config/season1';
import { getRepos } from '../../data';
import { purchases, useGameStore } from '../../state';
import { CARD_PX, cardView, type CardFormat } from '../card/cardModel';
import { TrophyCardFrame } from '../card/TrophyCardFrame';
import { useFakeDoor } from '../offers/FakeDoorSheet';
import { logStarterViewed, offerSession, purchaseMessage, STARTER_COPY, tapStarter } from '../offers/offers';
import { StarterOfferCard } from '../offers/StarterOfferCard';
import { useStarterOffer } from '../offers/useStarterOffer';
import { colors } from '../theme';
import { useDayKey } from '../today/useToday';

/** Room the starter card takes under the buttons, so the preview shrinks to keep it on screen. */
const OFFER_HEIGHT = 190;

const FORMATS: readonly { id: CardFormat; label: string }[] = [
  { id: '4x5', label: 'Post 4:5' },
  { id: '9x16', label: 'Story 9:16' },
];

// The trophy card screen (design §4 screen 06, spec §5): a live preview with the Post/Story toggle,
// then Share: view-shot captures the frame at 1080 px wide and expo-sharing opens the sheet.
export function TrophyCardScreen() {
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const draft = useGameStore((s) => s.cardDraft);
  const day = useDayKey();
  const [format, setFormat] = useState<CardFormat>('4x5');
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const starter = useStarterOffer();
  const fakeDoor = useFakeDoor();
  const owner = useId();
  const [offerDismissed, setOfferDismissed] = useState(false);
  const offerViewLogged = useRef(false);

  useEffect(() => {
    useGameStore.getState().setScreen('card');
  }, []);

  // Spec §6: once `first_session_complete` has fired, the Tackle Box Starter sits under the card,
  // shown automatically at most once per app session during its 72 h window.
  // This screen keeps the session's slot once it has it (a later card screen gets none).
  const showOffer = !offerDismissed && draft !== null && starter.phase === 'window' && starter.visible && offerSession.claim('starter_auto', owner);
  useEffect(() => {
    if (!showOffer || offerViewLogged.current) return;
    offerViewLogged.current = true;
    logStarterViewed(getRepos().analytics, 'trophy_card', starter.variant, starter.hoursLeft);
  }, [showOffer, starter.variant, starter.hoursLeft]);
  const onGetStarter = async () => {
    const outcome = await tapStarter({ ...getRepos(), purchases }, 'trophy_card', starter.variant);
    if (outcome?.status === 'fake_door') fakeDoor.open('starter_v1', 'trophy_card');
    const message = purchaseMessage(outcome);
    if (message) Alert.alert(STARTER_COPY.title, message);
  };

  const view = useMemo(() => (draft ? cardView(draft.fish, { dateKey: day, season: SEASON_1 }) : null), [draft, day]);
  // Fit the preview: full width less the margins, and short enough to leave room for the buttons.
  const maxH = screenH - insets.top - insets.bottom - 220 - (showOffer ? OFFER_HEIGHT : 0);
  const ratio = format === '4x5' ? 5 / 4 : 16 / 9;
  const width = Math.max(160, Math.min(screenW - 32, maxH / ratio));
  // With no snapshot there's no image to wait for. A snapshot that fails to load is dropped, so the
  // card falls back to the night colour and Share still works.
  const snapshotUri = draft?.snapshotUri && draft.snapshotUri !== failed ? draft.snapshotUri : null;
  const ready = !snapshotUri || loaded === snapshotUri;
  const onImageError = (message: string) => {
    if (!draft?.snapshotUri) return;
    getRepos().crash.recordError(new Error(message), { during: 'card_snapshot_load' });
    setFailed(draft.snapshotUri);
  };

  const share = async () => {
    if (!draft || !frame.current || busy || !ready) return;
    setBusy(true);
    const { analytics, share: shareRepo, crash } = getRepos();
    const params = { surface: 'trophy_card', format, rarity: draft.fish.rarity };
    analytics.logEvent('share_started', params);
    try {
      const uri = await shareRepo.captureView(frame.current, CARD_PX[format]);
      // Dev only: QA pulls the captured PNG from logcat's path to check its size, the lake and the QR.
      if (__DEV__) console.log(`TL_CARD ${format} ${uri}`);
      const result = await shareRepo.shareImage(uri, 'trophy_card');
      if (result.completed) analytics.logEvent('share_completed', params);
    } catch (e) {
      crash.recordError(e, { during: 'trophy_card_share' });
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    useGameStore.getState().setCardDraft(null);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  if (!draft || !view) {
    return (
      <View style={[styles.root, styles.empty, { paddingTop: insets.top }]}>
        <Text style={styles.emptyText}>No catch to show yet.</Text>
        <Pressable style={styles.secondary} onPress={close} accessibilityRole="button">
          <Text style={styles.secondaryText}>Back to the lake</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView style={styles.root} contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]} testID="card-screen">
        <View style={styles.toggle} accessibilityRole="radiogroup">
          {FORMATS.map((f) => (
            <Pressable
              key={f.id}
              onPress={() => setFormat(f.id)}
              style={[styles.toggleItem, format === f.id && styles.toggleOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: format === f.id }}
              testID={`card-format-${f.id}`}
            >
              <Text style={styles.toggleText}>{f.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.preview}>
          <TrophyCardFrame
            ref={frame}
            view={view}
            rarity={draft.fish.rarity}
            format={format}
            width={width}
            snapshotUri={snapshotUri}
            onImageLoad={() => setLoaded(snapshotUri)}
            onImageError={onImageError}
          />
        </View>

        <Pressable style={[styles.primary, (!ready || busy) && styles.dim]} onPress={() => void share()} disabled={!ready || busy} accessibilityRole="button" testID="card-share">
          <Text style={styles.primaryText}>{busy ? 'Sharing…' : 'Share'}</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={close} accessibilityRole="button" testID="card-close">
          <Text style={styles.secondaryText}>Back to the catch</Text>
        </Pressable>
        {showOffer && starter.priceLabel !== null && (
          <StarterOfferCard priceLabel={starter.priceLabel} hoursLeft={starter.hoursLeft} onGet={() => void onGetStarter()} onNotNow={() => setOfferDismissed(true)} />
        )}
      </ScrollView>
      {fakeDoor.element}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  content: { alignItems: 'center', paddingHorizontal: 16 },
  empty: { alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 18, fontWeight: '800', color: colors.ink },
  toggle: { flexDirection: 'row', backgroundColor: colors.paperSunk, borderRadius: 24, padding: 4, alignSelf: 'stretch' },
  toggleItem: { flex: 1, minHeight: 48, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  toggleOn: { backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ember },
  toggleText: { fontSize: 16, fontWeight: '800', color: colors.ink },
  preview: { marginTop: 12, borderRadius: 12, overflow: 'hidden' },
  primary: { marginTop: 16, alignSelf: 'stretch', height: 56, borderRadius: 28, backgroundColor: colors.ember, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 19, fontWeight: '800', color: colors.ink },
  dim: { opacity: 0.5 },
  secondary: { marginTop: 8, minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 16, fontWeight: '800', color: colors.lake, textDecorationLine: 'underline' },
});
