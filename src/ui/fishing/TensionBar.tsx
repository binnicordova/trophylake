// The tension reel bar (design §4, screen 04). Colour-blind safe: every zone differs by pattern,
// label and needle badge, not only colour. The SVG patterns render once; the bands, brackets and
// needle move with natively driven Animated transforms that the controller sets every frame, so a
// fight costs the JS thread one bridge message per value and re-renders this component only when
// the zone changes (for the badge).
import { memo, useEffect, useMemo, type ReactNode } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import type { TensionZone } from '../../game/reel';
import { NEEDLE_BADGE, SNAP_FRACTION } from './hudModel';
import { colors } from '../theme';

export const BAR_H = 34;

const Fill = memo(function Fill({ id, width, kind }: { id: string; width: number; kind: 'dots' | 'stripes' | 'zigzag' }) {
  const bg = kind === 'dots' ? colors.slack : kind === 'stripes' ? colors.easy : colors.snap;
  return (
    <Svg width={width} height={BAR_H}>
      <Defs>
        {kind === 'dots' && (
          <Pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse">
            <Rect width={8} height={8} fill={bg} />
            <Circle cx={4} cy={4} r={1.7} fill={colors.night} fillOpacity={0.55} />
          </Pattern>
        )}
        {kind === 'stripes' && (
          <Pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Rect width={8} height={8} fill={bg} />
            <Rect width={3} height={8} fill={colors.night} fillOpacity={0.35} />
          </Pattern>
        )}
        {kind === 'zigzag' && (
          <Pattern id={id} width={10} height={8} patternUnits="userSpaceOnUse">
            <Rect width={10} height={8} fill={bg} />
            <Path d="M0 6 L2.5 2 L5 6 L7.5 2 L10 6" stroke={colors.paper} strokeWidth={1.6} fill="none" />
          </Pattern>
        )}
      </Defs>
      <Rect width={width} height={BAR_H} fill={`url(#${id})`} />
    </Svg>
  );
});

/**
 * A layer from fraction `from` to the bar's right end, clipping a full-width pattern so it stays put.
 * Layers are painted in order of `from`, so each one covers the last from its own left edge and the
 * bar's clip trims the right. Only `translateX` moves, so the native driver can run it.
 */
type Node = Parameters<typeof Animated.multiply>[0];

function Band({ from, width, children }: { from: Node; width: number; children?: ReactNode }) {
  const { x, back } = useMemo(() => {
    const left = Animated.multiply(from, width);
    return { x: left, back: Animated.multiply(left, -1) };
  }, [from, width]);
  return (
    <Animated.View style={[styles.band, { width, transform: [{ translateX: x }] }]}>
      <Animated.View style={{ position: 'absolute', top: 0, width, transform: [{ translateX: back }] }}>{children}</Animated.View>
    </Animated.View>
  );
}

/**
 * Hands the bar's values to the native animated module. After that, the controller's per-frame
 * `setValue` is one bridge message and the UI thread moves the bands, brackets, needle and badge,
 * with no JS-side prop flush (measured at 1.3–2 ms per value per frame on the Samsung SM-A266M).
 * Only transforms read these values, which the native driver supports. A value stays native.
 */
function useNativeDriven(tension: Animated.Value, zoneLo: Animated.Value, zoneHi: Animated.Value) {
  useEffect(() => {
    for (const v of [tension, zoneLo, zoneHi]) {
      const now = (v as unknown as { __getValue(): number }).__getValue();
      Animated.timing(v, { toValue: now, duration: 0, useNativeDriver: true, isInteraction: false }).start();
    }
  }, [tension, zoneLo, zoneHi]);
}

export interface TensionBarProps {
  width: number;
  tension: Animated.Value;
  zoneLo: Animated.Value;
  zoneHi: Animated.Value;
  zone: TensionZone;
}

/** Everything that never changes during a fight: drawn once, then moved only by Animated values. */
const BarBody = memo(function BarBody({ width, tension, zoneLo, zoneHi }: Omit<TensionBarProps, 'zone'>) {
  const inner = width - 6; // inside the 3 dp outline
  const moving = useMemo(
    () => ({
      snapFrom: Animated.add(zoneHi, Animated.multiply(Animated.subtract(1, zoneHi), SNAP_FRACTION)),
      bracketL: Animated.add(Animated.multiply(zoneLo, inner), -1),
      bracketR: Animated.add(Animated.multiply(zoneHi, inner), -5),
      needle: Animated.add(Animated.multiply(tension, inner), -8),
    }),
    [zoneLo, zoneHi, tension, inner],
  );
  return (
    <>
      <View style={[styles.bar, { width }]}>
        <Fill id="tl-slack" width={inner} kind="dots" />
        <Band from={zoneLo} width={inner}>
          <View style={{ width: inner, height: BAR_H, backgroundColor: colors.sweet }} />
        </Band>
        <Band from={zoneHi} width={inner}>
          <Fill id="tl-easy" width={inner} kind="stripes" />
        </Band>
        <Band from={moving.snapFrom} width={inner}>
          <Fill id="tl-snap" width={inner} kind="zigzag" />
        </Band>
      </View>
      {/* Heavy ink brackets frame the sweet spot. They sit outside the clipped bar. */}
      <Animated.View style={[styles.bracket, styles.bracketL, { transform: [{ translateX: moving.bracketL }] }]} />
      <Animated.View style={[styles.bracket, styles.bracketR, { transform: [{ translateX: moving.bracketR }] }]} />
      <Animated.View style={[styles.needleWrap, { transform: [{ translateX: moving.needle }] }]}>
        <View style={styles.badgeSlot} />
        <View style={styles.needle} />
      </Animated.View>
      <View style={styles.legend}>
        <Text style={styles.legendText}>∙∙ SLACK</Text>
        <Text style={styles.legendText}>▮ SWEET SPOT</Text>
        <Text style={styles.legendText}>{'/// EASY…'}</Text>
        <Text style={styles.legendText}>⩘ SNAP!</Text>
      </View>
    </>
  );
});

/** The needle's status badge: the only part that re-renders, and only when the zone changes. */
function Badge({ width, tension, zone }: { width: number; tension: Animated.Value; zone: TensionZone }) {
  const x = useMemo(() => Animated.add(Animated.multiply(tension, width - 6), -10), [tension, width]);
  return (
    <Animated.View style={[styles.badgeWrap, { transform: [{ translateX: x }] }]} pointerEvents="none">
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{NEEDLE_BADGE[zone]}</Text>
      </View>
    </Animated.View>
  );
}

export const TensionBar = memo(function TensionBar({ width, tension, zoneLo, zoneHi, zone }: TensionBarProps) {
  useNativeDriven(tension, zoneLo, zoneHi);
  return (
    <View style={{ width }} testID="tension-bar" accessibilityLabel={`Line tension: ${zone === 'good' ? 'sweet spot' : zone}`}>
      <BarBody width={width} tension={tension} zoneLo={zoneLo} zoneHi={zoneHi} />
      <Badge width={width} tension={tension} zone={zone} />
    </View>
  );
});

const styles = StyleSheet.create({
  bar: { height: BAR_H + 6, borderRadius: 17, borderWidth: 3, borderColor: colors.night, overflow: 'hidden', backgroundColor: colors.slack },
  band: { position: 'absolute', top: 0, left: 0, height: BAR_H, overflow: 'hidden' },
  bracket: { position: 'absolute', top: -2, left: 3, width: 8, height: BAR_H + 10, borderColor: colors.ink, borderTopWidth: 4, borderBottomWidth: 4 },
  bracketL: { borderLeftWidth: 4 },
  bracketR: { borderRightWidth: 4 },
  needleWrap: { position: 'absolute', top: -22, left: 3, width: 16, alignItems: 'center' },
  badgeSlot: { height: 22 },
  badgeWrap: { position: 'absolute', top: -22, left: 3 },
  badge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  badgeText: { fontSize: 12, fontWeight: '900', color: colors.ink, lineHeight: 14 },
  needle: { width: 12, height: BAR_H + 8, borderRadius: 5, backgroundColor: colors.paper, borderWidth: 2.5, borderColor: colors.ink },
  legend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingHorizontal: 4 },
  legendText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4, color: colors.paper, textShadowColor: colors.night, textShadowRadius: 3 },
});
