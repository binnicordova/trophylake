import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { STARTER_COPY } from './offers';

/** The ribbon's text on night (design §4 screen 10). */
const RIBBON_TEXT = '#FFE08A';

export interface StarterOfferCardProps {
  priceLabel: string;
  /** The 72 h countdown chip; null once the window is over (Shop only). */
  hoursLeft: number | null;
  /** The diagonal BEST VALUE ribbon at the top of the Shop. */
  ribbon?: boolean;
  onGet(): void;
  /** [Not now] on the trophy card screen. The Shop card has none. */
  onNotNow?(): void;
}

/** The Tackle Box Starter card (design §4 screens 06 and 10). Its button opens the fake door. */
export function StarterOfferCard({ priceLabel, hoursLeft, ribbon, onGet, onNotNow }: StarterOfferCardProps) {
  return (
    <View style={styles.card} testID="starter-offer">
      {ribbon && (
        <View style={styles.ribbon} pointerEvents="none">
          <Text style={styles.ribbonText}>{STARTER_COPY.ribbon}</Text>
        </View>
      )}
      {hoursLeft !== null && (
        <View style={styles.chip}>
          <Text style={styles.chipText} testID="starter-countdown">
            {STARTER_COPY.chip(hoursLeft)}
          </Text>
        </View>
      )}
      <Text style={styles.title}>{STARTER_COPY.title}</Text>
      <Text style={styles.looks}>{STARTER_COPY.looksOnly}</Text>
      <Text style={styles.contents}>{STARTER_COPY.contents}</Text>
      <View style={styles.row}>
        {onNotNow && (
          <Pressable onPress={onNotNow} style={styles.notNow} accessibilityRole="button" testID="starter-not-now">
            <Text style={styles.notNowText}>{STARTER_COPY.notNow}</Text>
          </Pressable>
        )}
        <Pressable onPress={onGet} style={styles.get} accessibilityRole="button" testID="starter-get">
          <Text style={styles.getText}>{STARTER_COPY.get(priceLabel)}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    marginTop: 16,
    padding: 16,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.ember,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  ribbon: {
    position: 'absolute',
    top: 18,
    right: -44,
    width: 170,
    paddingVertical: 4,
    backgroundColor: colors.night,
    transform: [{ rotate: '35deg' }],
    alignItems: 'center',
  },
  ribbonText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: RIBBON_TEXT },
  chip: { alignSelf: 'flex-start', marginBottom: 8, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: colors.paperSunk },
  chipText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4, color: colors.ink },
  title: { fontSize: 22, fontWeight: '800', color: colors.ink },
  looks: { marginTop: 2, fontSize: 14, fontWeight: '800', color: colors.lake },
  contents: { marginTop: 6, fontSize: 14, lineHeight: 19, color: colors.inkMuted },
  row: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  notNow: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' },
  notNowText: { fontSize: 16, fontWeight: '800', color: colors.inkMuted },
  get: { minHeight: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: colors.ember, justifyContent: 'center' },
  getText: { fontSize: 17, fontWeight: '800', color: colors.ink },
});
