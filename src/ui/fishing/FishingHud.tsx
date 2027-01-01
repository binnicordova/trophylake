// The 2D fishing HUD over the lake (design §4 screens 02–05): the cast ring and power capsule, the
// bite cue and HOOK!, the tension bar and reel button, and the catch-result card. It switches on the
// controller's phase; everything that moves per frame is an Animated value (FishingController).
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { markPerf } from '../../scene/frameStats';
import { Animated, BackHandler, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import type { CatchChoice, CatchReward } from '../../config/economy';
import { generateFish, type Fish } from '../../game/fish';
import type { FishingController, HudSnapshot } from './FishingController';
import { backTarget, choicesStacked, COPY, fishDisplayName, formatLength, formatWeight, formatWeightKg, RARITY_CHIPS, rarityChipText, REEL_HEADER, type BackTarget } from './hudModel';
import { CARD_COPY } from '../card/cardModel';
import { colors } from '../theme';
import { TensionBar } from './TensionBar';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface FishingHudProps {
  controller: FishingController;
  hud: HudSnapshot;
  /** The landed fish waiting on the result card (the store's pendingCatch). */
  pending: Fish | null;
  /** Coins and XP each choice would give for `fish`, for the button labels. */
  rewardFor: (fish: Fish, choice: CatchChoice) => CatchReward;
  onChoice: (choice: CatchChoice) => void;
  /** A short message after a choice ("Sold for 120 coins."). */
  toast: string | null;
  firstCatch: boolean;
  /** The next cast is the tutorial catch (the coach's first step shows on the idle dock). */
  tutorialNext: boolean;
  bottomInset: number;
  /** "Make a trophy card" on the catch card (spec §5.1: always available there). Omit to hide it. */
  onMakeCard?: () => void;
  /** Offer the card with "That's a trophy. Show it off?" (a rare fish or the daily trophy). */
  promptCard?: boolean;
}

function Coach({ step }: { step: 0 | 1 | 2 }) {
  const c = COPY.tutorial[step]!;
  return (
    <View style={styles.coach} testID={`coach-${step + 1}`} pointerEvents="none">
      <Text style={styles.coachTitle}>{c.title}</Text>
      <Text style={styles.coachBody}>{c.body}</Text>
    </View>
  );
}

/** Swipe up from the ring: length sets power, sideways drag sets aim (design §4 screen 02). */
const CastRing = memo(function CastRing({ controller, bottomInset }: { controller: FishingController; bottomInset: number }) {
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_e, g) => controller.setAim({ dx: g.dx, dy: g.dy }),
        onPanResponderRelease: (_e, g) => {
          controller.cast({ dx: g.dx, dy: g.dy });
        },
        onPanResponderTerminate: () => controller.setAim(null),
      }),
    [controller],
  );
  const fillH = controller.power.interpolate({ inputRange: [0, 1], outputRange: [0, 214] });
  return (
    <>
      <View style={[styles.capsule, { bottom: bottomInset + 150 }]} pointerEvents="none" testID="power-capsule">
        <Animated.View style={[styles.capsuleFill, { height: fillH }]}>
          <Svg width={28} height={214} style={{ position: 'absolute', bottom: 0 }}>
            <Defs>
              <Pattern id="tl-power" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <Rect width={8} height={8} fill={colors.ember} />
                <Rect width={3} height={8} fill={colors.paper} fillOpacity={0.45} />
              </Pattern>
            </Defs>
            <Rect width={28} height={214} fill="url(#tl-power)" />
          </Svg>
        </Animated.View>
        {(['Far', 'Mid', 'Near'] as const).map((label, i) => (
          <Text key={label} style={[styles.tick, { top: 8 + i * 84 }]}>
            {label}
          </Text>
        ))}
      </View>
      <View style={[styles.ringZone, { bottom: bottomInset + 24 }]} {...pan.panHandlers} testID="cast-ring" accessibilityLabel="Cast: swipe up from the ring">
        <View style={styles.ring}>
          <Text style={styles.ringArrow}>↑</Text>
          <Text style={styles.ringLabel}>CAST</Text>
        </View>
        <Text style={styles.hint}>{COPY.castHint}</Text>
      </View>
    </>
  );
});

const BiteCue = memo(function BiteCue({ controller, bottomInset }: { controller: FishingController; bottomInset: number }) {
  // Tapping anywhere also hooks (design §4 screen 03).
  return (
    <Pressable style={StyleSheet.absoluteFill} onPressIn={() => controller.hook()} testID="bite-anywhere">
      <View style={styles.balloon} pointerEvents="none">
        <Text style={styles.balloonText}>!</Text>
      </View>
      <Text style={styles.biteText} pointerEvents="none">
        {COPY.bite}
      </Text>
      <View style={[styles.hookWrap, { bottom: bottomInset + 40 }]} pointerEvents="box-none">
        <Pressable style={styles.hookButton} onPressIn={() => controller.hook()} testID="hook-button" accessibilityLabel="Hook the fish">
          <Text style={styles.hookText}>HOOK!</Text>
        </Pressable>
      </View>
    </Pressable>
  );
});

const RING_R = 66;
const RING_C = 2 * Math.PI * RING_R;

/** The % landed ring: drawn once, its dash offset driven natively by the progress value. */
const ReelRing = memo(function ReelRing({ dash }: { dash: Animated.AnimatedInterpolation<number> }) {
  return (
    <Svg width={148} height={148} style={StyleSheet.absoluteFill}>
      <Circle cx={74} cy={74} r={RING_R} stroke={colors.paper} strokeOpacity={0.45} strokeWidth={8} fill="none" />
      <AnimatedCircle
        cx={74}
        cy={74}
        r={RING_R}
        stroke={colors.coin}
        strokeWidth={8}
        fill="none"
        strokeDasharray={`${RING_C} ${RING_C}`}
        strokeDashoffset={dash}
        strokeLinecap="round"
        transform="rotate(-90 74 74)"
      />
    </Svg>
  );
});

/**
 * Hold anywhere (or the 124 dp reel button) to reel; a ring around it shows % landed. Memoised on the
 * few snapshot fields it shows, so a bite or a landed fish doesn't re-render it.
 */
const ReelHud = memo(function ReelHud({ controller, zone, fishPhase, fighting, bottomInset }: { controller: FishingController; zone: HudSnapshot['zone']; fishPhase: HudSnapshot['fishPhase']; fighting: boolean; bottomInset: number }) {
  const { width } = useWindowDimensions();
  const [holding, setHolding] = useState(false);
  const barW = Math.min(316, width - 32);
  const dash = useMemo(() => controller.progress.interpolate({ inputRange: [0, 1], outputRange: [RING_C, 0] }), [controller]);
  const press = (on: boolean) => {
    controller.setHolding(on);
    setHolding(on);
  };
  return (
    <View
      style={StyleSheet.absoluteFill}
      onStartShouldSetResponder={() => true}
      onResponderGrant={() => press(true)}
      onResponderRelease={() => press(false)}
      onResponderTerminate={() => press(false)}
      testID="reel-anywhere"
    >
      <View style={[styles.reelTop, { bottom: bottomInset + 200 }]} pointerEvents="none">
        <Text style={[styles.runChip, fishPhase === 'calm' && styles.hidden]}>{fishPhase === 'warning' ? 'Here it comes…' : 'It’s running!'}</Text>
        <Text style={styles.reelHeader} testID="reel-header">
          {REEL_HEADER[zone]}
        </Text>
        <TensionBar width={barW} tension={controller.tension} zoneLo={controller.zoneLo} zoneHi={controller.zoneHi} zone={zone} />
      </View>
      <View style={[styles.reelButtonWrap, { bottom: bottomInset + 28 }]} pointerEvents="none" testID="reel-button">
        <ReelRing dash={dash} />
        <View style={[styles.reelButton, holding && fighting && styles.reelButtonDown]}>
          <Text style={styles.reelText}>{holding && fighting ? 'REELING' : 'HOLD'}</Text>
          <Text style={styles.reelSub}>to reel</Text>
        </View>
      </View>
    </View>
  );
});

const WaitingHint = memo(function WaitingHint({ controller, bottomInset }: { controller: FishingController; bottomInset: number }) {
  return (
    <View style={[styles.waiting, { bottom: bottomInset + 32 }]} pointerEvents="box-none">
      <Text style={styles.hint}>{COPY.waiting}</Text>
      <Pressable style={styles.smallButton} onPress={() => controller.reelIn()} testID="reel-in-button">
        <Text style={styles.smallButtonText}>Reel in</Text>
      </Pressable>
    </View>
  );
});

/** Shown in the hidden card before the first catch, so its fonts and layout are ready at startup. */
const PLACEHOLDER_FISH: Fish = generateFish(1, 'bluegill');

function ChoiceButton({ label, sub, color, ink, flex, stacked, onPress, testID, disabled = false }: { label: string; sub?: string; color: string; ink: string; flex: number; stacked: boolean; onPress: () => void; testID: string; disabled?: boolean }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.choice, stacked ? styles.choiceStacked : { flex }, { backgroundColor: color }, pressed && styles.pressed, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      testID={testID}
    >
      <Text style={[styles.choiceLabel, { color: ink }]}>{label}</Text>
      {sub ? <Text style={[styles.choiceSub, { color: ink }]}>{sub}</Text> : null}
    </Pressable>
  );
}

/**
 * Always mounted (in a hidden layer between catches) and updated in place: mounting the whole card on
 * the landed frame was a 42–44 ms commit on the Samsung, mostly layout and text measuring.
 */
const CatchResult = memo(function CatchResult({
  fish,
  rewardFor,
  onChoice,
  firstCatch,
  bottomInset,
  onMakeCard,
  promptCard,
}: {
  fish: Fish;
  rewardFor: FishingHudProps['rewardFor'];
  onChoice: FishingHudProps['onChoice'];
  firstCatch: boolean;
  bottomInset: number;
  onMakeCard?: () => void;
  promptCard?: boolean;
}) {
  const chip = RARITY_CHIPS[fish.rarity];
  const len = formatLength(fish.lengthCm);
  const release = rewardFor(fish, 'release');
  const sell = rewardFor(fish, 'sell');
  // A double tap can't pay twice: the store's resolvePendingCatch is one-shot (synchronous), so a
  // second tap finds no pending catch. A refused Keep (collection full) leaves the card up.
  const choose = (c: CatchChoice) => onChoice(c);
  // Large system fonts (AIN-187): three buttons in a row clip "Keep & mount" from 1.15x and split
  // "Release" at 2x, so the buttons stack full width, label and reward side by side.
  const stacked = choicesStacked(useWindowDimensions().fontScale);
  useLayoutEffect(() => markPerf('commit:result'), [fish]);
  return (
    <View style={[styles.card, { marginBottom: bottomInset + 12 }]} testID="catch-result">
      {firstCatch && <Text style={styles.cardKicker}>{COPY.firstCatch}</Text>}
      {!firstCatch && promptCard && onMakeCard && <Text style={styles.cardKicker}>{CARD_COPY.prompt}</Text>}
      <Text style={styles.cardName} testID="catch-name">
        {fishDisplayName(fish)}
      </Text>
      <View style={[styles.chip, { borderColor: chip.color }]}>
        <Text style={[styles.chipGlyph, { color: chip.color }]}>{chip.glyph}</Text>
        <Text style={styles.chipText}>{rarityChipText(fish)}</Text>
        <Text style={[styles.chipGlyph, { color: chip.color }]}>{'•'.repeat(chip.pips)}</Text>
      </View>
      <View style={styles.tiles}>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>LENGTH</Text>
          <Text style={styles.tileBig}>{len.inches}</Text>
          <Text style={styles.tileSmall}>{len.cm}</Text>
        </View>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>WEIGHT</Text>
          <Text style={styles.tileBig} testID="catch-weight">
            {formatWeight(fish.weightLb)}
          </Text>
          <Text style={styles.tileSmall}>{formatWeightKg(fish.weightLb)}</Text>
        </View>
      </View>
      <View style={[styles.choices, stacked && styles.choicesStacked]}>
        {/* The first catch is kept and mounted as the first trophy (spec §4), so only Keep is live. */}
        <ChoiceButton label={firstCatch ? COPY.keepAndMount : 'Keep'} color={colors.ember} ink={colors.ink} flex={1.25} stacked={stacked} onPress={() => choose('keep')} testID="result-keep" />
        <ChoiceButton label="Release" sub={`+${release.xp} XP`} color={colors.lake} ink={colors.paper} flex={1} stacked={stacked} onPress={() => choose('release')} testID="result-release" disabled={firstCatch} />
        <ChoiceButton label="Sell" sub={`+${sell.coins} coins`} color={colors.coin} ink={colors.ink} flex={1} stacked={stacked} onPress={() => choose('sell')} testID="result-sell" disabled={firstCatch} />
      </View>
      {!firstCatch && onMakeCard && (
        <Pressable onPress={onMakeCard} style={styles.makeCard} accessibilityRole="button" testID="result-make-card">
          <Text style={styles.makeCardText}>{CARD_COPY.make}</Text>
        </Pressable>
      )}
    </View>
  );
});

/**
 * A HUD layer that stays mounted and is only shown or hidden. Mounting the SVG bar or the capsule at
 * the moment of a hook or a cast costs a visible frame on mid-range phones; toggling opacity doesn't.
 * Hidden layers take no touches and are hidden from screen readers and Maestro.
 */
function Layer({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <View
      style={[StyleSheet.absoluteFill, !on && styles.off]}
      pointerEvents={on ? 'box-none' : 'none'}
      accessibilityElementsHidden={!on}
      importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </View>
  );
}

export interface FishingHudConnectedProps extends Omit<FishingHudProps, 'hud'> {
  /** The lake screen is focused: only then does the HUD take Android Back (not under /debug or another tab). */
  backEnabled: boolean;
  /** Android Back was pressed on the result card (the card stays up). */
  onBackOnCard: () => void;
}

/**
 * Android Back on the lake (AIN-128, `backTarget`): stays on the result card and inside a cast or
 * fight instead of leaving the app. Subscriptions run last-registered first, so this one, added
 * when the card or the cast starts, runs before React Navigation's root handler.
 */
function useLakeBack(target: BackTarget, enabled: boolean, onBackOnCard: () => void) {
  const onCard = useRef(onBackOnCard);
  useLayoutEffect(() => {
    onCard.current = onBackOnCard;
  });
  useEffect(() => {
    if (!enabled || target === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (target === 'card') onCard.current();
      return true;
    });
    return () => sub.remove();
  }, [enabled, target]);
}

/** FishingHud subscribed to the controller itself, so phase changes re-render only the HUD, not the screen. */
export function FishingHudConnected({ backEnabled, onBackOnCard, ...props }: FishingHudConnectedProps) {
  const hud = useSyncExternalStore(props.controller.subscribe, props.controller.snapshot);
  useLakeBack(backTarget(props.pending !== null, hud.phase), backEnabled, onBackOnCard);
  // Render-to-commit measured 3–5 ms on the emulator (dev bundle), so only the commit is marked.
  useLayoutEffect(() => markPerf('commit:hud'));
  return <FishingHud {...props} hud={hud} />;
}

export function FishingHud({ controller, hud, pending, rewardFor, onChoice, toast, firstCatch, tutorialNext, bottomInset, onMakeCard, promptCard }: FishingHudProps) {
  const phase = pending ? null : hud.phase;
  // The card keeps showing the last catch while hidden, so hiding it changes no text.
  const [cardFish, setCardFish] = useState<Fish>(PLACEHOLDER_FISH);
  if (pending && pending !== cardFish) setCardFish(pending);
  const message = phase === 'missed' ? COPY.missed : phase === 'escaped' ? COPY.escaped : toast;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {tutorialNext && phase === 'idle' && !toast && <Coach step={0} />}
      {hud.tutorial && (phase === 'waiting' || phase === 'bite') && <Coach step={1} />}
      {hud.tutorial && phase === 'fighting' && <Coach step={2} />}
      <Layer on={phase === 'idle'}>
        <CastRing controller={controller} bottomInset={bottomInset} />
      </Layer>
      <Layer on={phase === 'waiting'}>
        <WaitingHint controller={controller} bottomInset={bottomInset} />
      </Layer>
      <Layer on={phase === 'bite'}>
        <BiteCue controller={controller} bottomInset={bottomInset} />
      </Layer>
      <Layer on={phase === 'fighting'}>
        <ReelHud controller={controller} zone={hud.zone} fishPhase={hud.fishPhase} fighting={hud.phase === 'fighting'} bottomInset={bottomInset} />
      </Layer>
      {message && (pending || phase === 'idle' || phase === 'missed' || phase === 'escaped') && (
        <View style={styles.toast} pointerEvents="none" testID="fishing-message">
          <Text style={styles.toastText}>{message}</Text>
        </View>
      )}
      <Layer on={pending !== null}>
        <View style={styles.bottom} pointerEvents="box-none">
          <CatchResult fish={cardFish} rewardFor={rewardFor} onChoice={onChoice} firstCatch={firstCatch} bottomInset={bottomInset} onMakeCard={onMakeCard} promptCard={promptCard} />
        </View>
      </Layer>
    </View>
  );
}

const shadow = { textShadowColor: 'rgba(20,48,58,0.8)', textShadowRadius: 4 } as const;

const styles = StyleSheet.create({
  bottom: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', paddingHorizontal: 12 },
  coach: { position: 'absolute', top: '24%', left: 16, right: 16, backgroundColor: colors.paper, borderRadius: 18, padding: 16, borderWidth: 2, borderColor: colors.line },
  coachTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  coachBody: { fontSize: 16, lineHeight: 22, color: colors.inkMuted, marginTop: 4 },
  ringZone: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingTop: 40 },
  ring: {
    width: 116,
    height: 116,
    borderRadius: 58,
    borderWidth: 5,
    borderColor: colors.paper,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringArrow: { fontSize: 34, fontWeight: '900', color: colors.paper, lineHeight: 38 },
  ringLabel: { fontSize: 14, fontWeight: '800', letterSpacing: 1, color: colors.paper },
  hint: { marginTop: 10, fontSize: 16, fontWeight: '700', color: colors.paper, ...shadow },
  capsule: { position: 'absolute', right: 16, width: 34, height: 220, borderRadius: 17, borderWidth: 3, borderColor: colors.night, backgroundColor: 'rgba(255,247,234,0.55)', overflow: 'hidden', justifyContent: 'flex-end' },
  capsuleFill: { width: 28, overflow: 'hidden' },
  tick: { position: 'absolute', right: 34, width: 40, textAlign: 'right', fontSize: 11, fontWeight: '800', color: colors.paper, ...shadow },
  waiting: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  smallButton: { marginTop: 12, minHeight: 48, paddingHorizontal: 22, borderRadius: 24, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  smallButtonText: { fontSize: 16, fontWeight: '800', color: colors.ink },
  balloon: {
    position: 'absolute',
    top: '40%',
    alignSelf: 'center',
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.paper,
    borderWidth: 3,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  balloonText: { fontSize: 40, fontWeight: '900', color: colors.ink, lineHeight: 46 },
  biteText: { position: 'absolute', top: '49%', alignSelf: 'center', fontSize: 22, fontWeight: '800', color: colors.paper, ...shadow },
  hookWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  hookButton: { width: 140, height: 140, borderRadius: 70, backgroundColor: colors.ember, borderWidth: 4, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  hookText: { fontSize: 28, fontWeight: '900', color: colors.ink },
  reelTop: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  reelHeader: { fontSize: 18, fontWeight: '800', color: colors.paper, marginBottom: 30, ...shadow },
  runChip: { fontSize: 14, fontWeight: '800', color: colors.ink, backgroundColor: colors.sweet, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, marginBottom: 6, overflow: 'hidden' },
  hidden: { opacity: 0 },
  reelButtonWrap: { position: 'absolute', alignSelf: 'center', width: 148, height: 148, alignItems: 'center', justifyContent: 'center' },
  reelButton: { width: 124, height: 124, borderRadius: 62, backgroundColor: colors.lake, borderWidth: 4, borderColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  reelButtonDown: { backgroundColor: colors.night },
  reelText: { fontSize: 22, fontWeight: '900', color: colors.paper },
  reelSub: { fontSize: 13, fontWeight: '700', color: colors.paper },
  card: { backgroundColor: colors.paper, borderRadius: 22, padding: 16, borderWidth: 2, borderColor: colors.line },
  cardKicker: { fontSize: 14, fontWeight: '700', color: colors.lake, marginBottom: 4 },
  makeCard: { marginTop: 6, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  makeCardText: { fontSize: 16, fontWeight: '800', color: colors.lake, textDecorationLine: 'underline' },
  cardName: { fontSize: 24, fontWeight: '800', color: colors.ink },
  chip: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, borderWidth: 2, backgroundColor: colors.paperSunk },
  chipGlyph: { fontSize: 14, fontWeight: '900' },
  chipText: { fontSize: 14, fontWeight: '800', color: colors.ink },
  tiles: { flexDirection: 'row', gap: 10, marginTop: 12 },
  tile: { flex: 1, backgroundColor: colors.paperSunk, borderRadius: 14, padding: 10 },
  tileLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4, color: colors.inkMuted },
  tileBig: { fontSize: 26, fontWeight: '800', color: colors.ink, marginTop: 2 },
  tileSmall: { fontSize: 14, color: colors.inkMuted },
  choices: { flexDirection: 'row', gap: 8, marginTop: 14 },
  choicesStacked: { flexDirection: 'column' },
  choice: { minHeight: 64, paddingHorizontal: 4, paddingVertical: 6, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  choiceStacked: { minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, paddingHorizontal: 16 },
  choiceLabel: { fontSize: 19, fontWeight: '800', textAlign: 'center' },
  choiceSub: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.35 },
  off: { opacity: 0 },
  toast: { position: 'absolute', top: '42%', left: 24, right: 24, backgroundColor: colors.paper, borderRadius: 16, padding: 14, borderWidth: 2, borderColor: colors.line },
  toastText: { fontSize: 17, fontWeight: '700', color: colors.ink, textAlign: 'center' },
});
