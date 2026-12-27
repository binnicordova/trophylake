import { forwardRef, type ComponentRef, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { RARITY_CHIPS } from '../fishing/hudModel';
import { colors } from '../theme';
import { CARD_COPY, STORY_SAFE_FRACTION, type CardFormat, type CardView } from './cardModel';
import { QrCode } from './QrCode';
import type { Rarity } from '../../config/economy';

/** Design units: the card is laid out at 360 dp wide (1080 px at 3×) and scaled to `width`. */
const DESIGN_WIDTH = 360;
const SEASON_BORDER = '#FFC98F';
const NIGHT_55 = 'rgba(20,48,58,0.55)';

export interface TrophyCardFrameProps {
  view: CardView;
  rarity: Rarity;
  format: CardFormat;
  /** On-screen width; the capture is scaled up to 1080 px wide. */
  width: number;
  /** The lake's GL snapshot. Null shows the season's night colour behind the frame. */
  snapshotUri: string | null;
  onImageLoad?: () => void;
  /** The snapshot couldn't be loaded or decoded. The screen then drops it and shows the night colour. */
  onImageError?: (message: string) => void;
}

/**
 * The trophy card (design §5): the 3D snapshot full-bleed, the brand and chips on top, and the paper
 * panel with the measurements, rarity, QR code, the percentile slot and the footer. `collapsable` is
 * off so react-native-view-shot can find the view on Android.
 */
export const TrophyCardFrame = forwardRef<ComponentRef<typeof View>, TrophyCardFrameProps>(function TrophyCardFrame({ view, rarity, format, width, snapshotUri, onImageLoad, onImageError }, ref) {
  const k = width / DESIGN_WIDTH;
  const height = format === '4x5' ? (width * 5) / 4 : (width * 16) / 9;
  const safe = format === '9x16' ? height * STORY_SAFE_FRACTION : 12 * k;
  const chip = RARITY_CHIPS[rarity];
  const t = (size: number) => ({ fontSize: size * k, lineHeight: size * k * 1.2 });
  return (
    <View ref={ref} collapsable={false} style={[styles.card, { width, height }]} testID="trophy-card">
      {snapshotUri && (
        // fadeDuration={0}: without it Android captures the image mid-fade and the card comes out washed out (AIN-65).
        <Image
          source={{ uri: snapshotUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          fadeDuration={0}
          onLoad={onImageLoad}
          onError={(e) => onImageError?.(e.nativeEvent.error ?? 'image load failed')}
        />
      )}

      <View style={[styles.top, { top: safe, paddingHorizontal: 12 * k }]}>
        <Text allowFontScaling={false} style={[styles.wordmark, t(22), { paddingHorizontal: 10 * k, paddingVertical: 4 * k, borderRadius: 12 * k }]}>
          Trophy Lake
        </Text>
        <View style={styles.chips}>
          <Chip k={k} style={[styles.seasonChip, { borderWidth: 2 * k }]} textStyle={styles.onNight}>
            {view.season}
          </Chip>
          <Chip k={k} style={[styles.lakeChip, { marginTop: 6 * k }]} textStyle={styles.ink}>
            {view.lakeChip}
          </Chip>
        </View>
      </View>

      <View style={[styles.panel, { left: 12 * k, right: 12 * k, bottom: safe, padding: 12 * k, borderRadius: 18 * k }]}>
        <Text allowFontScaling={false} style={[styles.name, t(16)]} numberOfLines={1}>
          {view.name}
        </Text>
        <Text allowFontScaling={false} style={[styles.measure, t(29)]} testID="trophy-card-measure">
          {view.measure}
        </Text>
        <View style={[styles.rarity, { borderColor: chip.color, borderWidth: 2 * k, borderRadius: 12 * k, paddingHorizontal: 8 * k, paddingVertical: 2 * k }]}>
          <Text allowFontScaling={false} style={[styles.ink, styles.bold, t(12)]}>
            <Text style={{ color: chip.color }}>{chip.glyph} </Text>
            {view.rarity}
          </Text>
        </View>

        <View style={[styles.row, { marginTop: 10 * k }]}>
          <View style={styles.qr}>
            <QrCode value={view.qrValue} size={66 * k} />
            <Text allowFontScaling={false} style={[styles.muted, t(9), { marginTop: 2 * k }]}>
              {CARD_COPY.qrCaption}
            </Text>
          </View>
          {/* The percentile slot is always reserved (design §5), even when the line is empty. */}
          <View style={[styles.percentile, { marginLeft: 10 * k, borderRadius: 10 * k, borderWidth: 1.5 * k, padding: 8 * k }]} testID="trophy-card-percentile">
            <Text allowFontScaling={false} style={[styles.ink, styles.bold, t(13)]}>
              {view.percentile ?? ' '}
            </Text>
          </View>
        </View>

        <View style={[styles.footer, { marginTop: 10 * k }]}>
          <Text allowFontScaling={false} style={[styles.muted, t(10), styles.footerLeft]} numberOfLines={1}>
            {view.footerLeft}
          </Text>
          <View style={styles.footerRight}>
            <Text allowFontScaling={false} style={[styles.ink, styles.bold, t(10)]}>
              {CARD_COPY.playFree}
            </Text>
            <Text allowFontScaling={false} style={[styles.muted, t(9)]}>
              {view.shortLinkText}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
});

function Chip({ k, style, textStyle, children }: { k: number; style: object | object[]; textStyle: object; children: ReactNode }) {
  return (
    <View style={[{ borderRadius: 12 * k, paddingHorizontal: 8 * k, paddingVertical: 3 * k }, style]}>
      <Text allowFontScaling={false} style={[textStyle, styles.bold, { fontSize: 11 * k, lineHeight: 14 * k }]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', backgroundColor: colors.night },
  top: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  wordmark: { color: colors.paper, fontWeight: '900', backgroundColor: NIGHT_55, overflow: 'hidden' },
  chips: { alignItems: 'flex-end' },
  seasonChip: { backgroundColor: colors.night, borderColor: SEASON_BORDER },
  lakeChip: { backgroundColor: colors.paper },
  onNight: { color: colors.paper },
  ink: { color: colors.ink },
  muted: { color: colors.inkMuted },
  bold: { fontWeight: '800' },
  panel: { position: 'absolute', backgroundColor: colors.paper },
  name: { color: colors.ink, fontWeight: '800' },
  measure: { color: colors.ink, fontWeight: '800' },
  rarity: { alignSelf: 'flex-start', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  qr: { alignItems: 'center' },
  percentile: { flex: 1, borderStyle: 'dashed', borderColor: colors.inkMuted, justifyContent: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  footerLeft: { flex: 1, marginRight: 8 },
  footerRight: { alignItems: 'flex-end' },
});
