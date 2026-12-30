import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getRepos } from '../../data';
import { BottomSheet } from '../components/BottomSheet';
import { colors } from '../theme';
import { FAKE_DOOR_COPY, logFakeDoorResponse, type FakeDoorOffer, type FakeDoorResponse, type OfferSurface } from './offers';

const TOAST_MS = 2500;

/**
 * The fake-door bottom sheet (design §4 screen 11, spec §6 copy verbatim): [Notify me] and
 * [Not now]. No confirmation, no payment form, nothing granted. Back or a tap outside dismisses it.
 */
export function FakeDoorSheet({ visible, onRespond }: { visible: boolean; onRespond(response: FakeDoorResponse): void }) {
  return (
    <BottomSheet visible={visible} onClose={() => onRespond('dismissed')} closeOnBackdrop grabber style={styles.sheet} testID="fake-door-sheet">
      <Text style={styles.title}>{FAKE_DOOR_COPY.title}</Text>
      <Text style={styles.body}>{FAKE_DOOR_COPY.body}</Text>
      <Pressable style={styles.primary} onPress={() => onRespond('notify')} accessibilityRole="button" testID="fake-door-notify">
        <Text style={styles.primaryText}>{FAKE_DOOR_COPY.notify}</Text>
      </Pressable>
      <Pressable style={styles.secondary} onPress={() => onRespond('not_now')} accessibilityRole="button" testID="fake-door-not-now">
        <Text style={styles.secondaryText}>{FAKE_DOOR_COPY.notNow}</Text>
      </Pressable>
    </BottomSheet>
  );
}

/**
 * The sheet plus its "heads-up" toast, for a screen with a buy button. `open(offer, surface)` shows
 * the sheet; the answer is logged as `fake_door_response`.
 */
export function useFakeDoor(): { open(offer: FakeDoorOffer, surface: OfferSurface): void; element: ReactNode } {
  const [target, setTarget] = useState<{ offer: FakeDoorOffer; surface: OfferSurface } | null>(null);
  const [toast, setToast] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const open = useCallback((offer: FakeDoorOffer, surface: OfferSurface) => setTarget({ offer, surface }), []);
  const onRespond = (response: FakeDoorResponse) => {
    if (!target) return;
    logFakeDoorResponse(getRepos().analytics, target.offer, target.surface, response);
    setTarget(null);
    if (response === 'notify') {
      setToast(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setToast(false), TOAST_MS);
    }
  };

  const element = (
    <>
      <FakeDoorSheet visible={target !== null} onRespond={onRespond} />
      {toast && (
        <View style={styles.toast} pointerEvents="none" testID="fake-door-toast">
          <Text style={styles.toastText}>{FAKE_DOOR_COPY.notifiedToast}</Text>
        </View>
      )}
    </>
  );
  return { open, element };
}

const styles = StyleSheet.create({
  sheet: { paddingTop: 10 },
  title: { fontSize: 28, fontWeight: '800', color: colors.ink },
  body: { marginTop: 8, fontSize: 16, lineHeight: 22, color: colors.ink },
  primary: { marginTop: 20, height: 56, borderRadius: 28, backgroundColor: colors.ember, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 19, fontWeight: '800', color: colors.ink },
  secondary: { marginTop: 6, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 16, fontWeight: '800', color: colors.inkMuted },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 96,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.night,
  },
  toastText: { fontSize: 15, fontWeight: '700', color: colors.paper, textAlign: 'center' },
});
