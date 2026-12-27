import { Link, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { catchReward, gearStats, resolveEconomy, type CatchChoice } from '../../config/economy';
import { SEASON_1 } from '../../config/season1';
import { getRepos } from '../../data';
import { debugBridge } from '../../debug';
import type { FishingCue, FishingState } from '../../game/fishing';
import { dateKeyUtc } from '../../game/rng';
import { resetCountdown, todaysLakeGear, type TodaysLake } from '../../game/todaysLake';
import { FishingRig, frameStats, LakeCanvas, LakeScene, markPerf, MAX_DPR, perfMarks, recentFrameTimes, toScenePalette, type FightFrameStats, type ScenePalette } from '../../scene';
import { useGameStore } from '../../state';
import { FpsHud } from '../components/FpsHud';
import { TAB_BAR_HEIGHT } from '../components/TabBar';
import { FishingController } from '../fishing/FishingController';
import { FishingHudConnected } from '../fishing/FishingHud';
import { COPY } from '../fishing/hudModel';
import { SessionTracker } from '../session/SessionTracker';
import { colors } from '../theme';
import { attemptsLeft, lakeFor, lakeTitle, nextDailyCast, TODAY_COPY } from '../today/todayModel';
import { currentDayKey, useDayKey } from '../today/useToday';

const TOAST_MS = 2400;
const ECONOMY_ATTEMPTS = resolveEconomy().todaysLakeAttempts;
/** The first reward ("Mounted!") stays up longer: it's the moment the first session builds to. */
const FIRST_REWARD_TOAST_MS = 4000;
/** How often to try the once-per-launch `perf_sample` (it needs ~10 s of rendered frames). */
const PERF_SAMPLE_MS = 30_000;
/** When the JS bundle loaded: the in-app clock for the first-session timings (spec §4). */
const OPENED_AT = Date.now();

/** Cues that end a cast: a Today's Lake attempt is over. */
const END_CUES: readonly FishingCue[] = ['landed', 'escaped', 'missed', 'reeled_in'];
/** A fresh seed per app launch for the loop's fish rolls (the debug bridge's `set_date_seed` sets the date key, not this). */
const newSessionSeed = () => Math.floor(Date.now() / 1000) >>> 0;

// Home: the dock at the lake, ready to fish at once (design §4 screen 01: no title screen). The
// 3D rig follows the cast, the bite and the fight; the HUD is 2D over it.
export function HomeScreen() {
  const coins = useGameStore((s) => s.coins);
  const pending = useGameStore((s) => s.pendingCatch?.fish ?? null);
  const tutorialNext = useGameStore((s) => s.hydrated && s.catchesTotal === 0);
  const hydrated = useGameStore((s) => s.hydrated);
  const insets = useSafeAreaInsets();
  const [palette, setPalette] = useState<ScenePalette>(() => toScenePalette(SEASON_1.palette));
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showDebug = debugBridge.isEnabled();
  const focused = useIsFocused(); // the lake stops rendering while /debug (or any screen) is on top

  const [tracker] = useState(
    () =>
      new SessionTracker({
        analytics: getRepos().analytics,
        store: useGameStore,
        openedAt: OPENED_AT,
        log: debugBridge.isEnabled() ? (line) => console.log(line) : undefined,
      }),
  );
  // "That's today's lake! New one in 6h 42m.": set when the day's last attempt ends, shown once the
  // dock is idle again, cleared by the next cast.
  const [dailyDoneLine, setDailyDoneLine] = useState<string | null>(null);
  const [controller] = useState(() => {
    const sessionSeed = newSessionSeed();
    // A Today's Lake cast in flight: the lake it was cast on, fixed at cast time.
    let dailyLakeOfCast: TodaysLake | null = null;
    return new FishingController({
      context: () => {
        const s = useGameStore.getState();
        const tutorial = s.catchesTotal === 0;
        // In Today's Lake mode a cast is the day's next attempt, with gear evened out (spec §3).
        const daily = !tutorial && s.lakeMode === 'daily' ? nextDailyCast(s, currentDayKey(s)) : null;
        dailyLakeOfCast = daily?.lake ?? null;
        return daily ? { sessionSeed, gear: todaysLakeGear(), tutorial: false, daily } : { sessionSeed, gear: gearStats(s.gear), tutorial };
      },
      canCast: () => {
        const s = useGameStore.getState();
        if (!s.hydrated || s.pendingCatch !== null) return false;
        // Out of attempts (or one is still settling): no cast until the player picks free fishing.
        return s.lakeMode !== 'daily' || s.catchesTotal === 0 || nextDailyCast(s, currentDayKey(s)) !== null;
      },
      onLanded: (fish) => useGameStore.getState().landCatch(fish),
      autoReel: () => debugBridge.autoReel(),
      // QA scripts and Maestro follow the loop through logcat.
      onCue: (cue: FishingCue, state: FishingState) => {
        if (debugBridge.isEnabled()) console.log('TL_CUE ' + cue);
        const lake = dailyLakeOfCast;
        const daily = lake ? { lake, landed: state.phase === 'landed' ? state.fish : null } : null;
        tracker.onCue(cue, useGameStore.getState().catchesTotal === 0, daily);
        if (cue === 'cast') setDailyDoneLine(null);
        if (lake && END_CUES.includes(cue)) {
          dailyLakeOfCast = null;
          const s = useGameStore.getState();
          if (attemptsLeft(s, lake.dateKey) === 0) {
            s.setLakeMode('free');
            setDailyDoneLine(TODAY_COPY.done(resetCountdown(Date.now())));
          }
        }
      },
    });
  });
  // Narrow subscriptions: the screen (and the canvas under it) re-renders only when the hooked fish
  // changes or the dock goes idle / busy, not on every phase, zone or run change. The HUD subscribes itself.
  const hudFish = useSyncExternalStore(controller.subscribe, () => controller.snapshot().fish);
  const idle = useSyncExternalStore(controller.subscribe, () => controller.snapshot().phase === 'idle');
  const lineOut = useSyncExternalStore(controller.subscribe, () => {
    const p = controller.snapshot().phase;
    return p === 'casting' || p === 'waiting';
  });

  useEffect(() => {
    perfMarks.on = showDebug; // debug-only marks that explain slow fight frames
  }, [showDebug]);

  useEffect(() => {
    if (focused) useGameStore.getState().setScreen('home');
  }, [focused]);

  useEffect(() => {
    debugBridge.setFpsSource(() => frameStats.instFps);
    let live = true;
    getRepos()
      .season.current()
      .then((s) => {
        if (live && s.id !== SEASON_1.id) setPalette(toScenePalette(s.palette));
      })
      .catch((e: unknown) => getRepos().crash.recordError(e, { during: 'season_load' }));
    return () => {
      live = false;
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // Analytics: the open (return_visit, tutorial_begin) once the save is loaded, the session summary
  // when the app leaves the foreground, a new session (and return_visit) when it comes back, and one
  // perf_sample per launch.
  useEffect(() => {
    if (hydrated) tracker.onReady(dateKeyUtc(new Date()));
  }, [hydrated, tracker]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') tracker.onBackground();
      else if (next === 'active') tracker.onForeground(dateKeyUtc(new Date()));
    });
    return () => sub.remove();
  }, [tracker]);
  useEffect(() => {
    if (!focused) return;
    const id = setInterval(() => {
      const t0 = performance.now();
      if (tracker.samplePerf(recentFrameTimes(), `dpr${MAX_DPR}`)) clearInterval(id);
      markPerf(`perfsample:${Math.round(performance.now() - t0)}ms`);
    }, PERF_SAMPLE_MS);
    return () => clearInterval(id);
  }, [focused, tracker]);

  // Debug bridge: `force_bite` works while the line is in the air or the water.
  useEffect(() => {
    if (!lineOut) return;
    return debugBridge.onForceBite(() => {
      controller.forceBite();
    });
  }, [lineOut, controller]);

  const showToast = useCallback((text: string, ms: number = TOAST_MS) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);

  const firstCatch = useGameStore((s) => s.catchesTotal === 0);
  const rewardFor = useCallback((choice: CatchChoice) => (pending ? catchReward(pending, choice) : { coins: 0, xp: 0 }), [pending]);
  const onChoice = useCallback(
    (choice: CatchChoice) => {
      const store = useGameStore.getState();
      const caught = store.pendingCatch;
      if (!caught) return;
      // The tutorial catch is always kept and mounted: the first reward (spec §4).
      const tutorial = store.catchesTotal === 0;
      if (tutorial && choice !== 'keep') return;
      const reward = store.resolvePendingCatch(choice);
      if (!reward) {
        showToast(COPY.collectionFull);
        return;
      }
      const { mountedFirstTrophy } = tracker.onChoice(choice, reward, caught.fish, tutorial);
      if (mountedFirstTrophy) showToast(COPY.mounted, FIRST_REWARD_TOAST_MS);
      else showToast(choice === 'keep' ? COPY.kept : choice === 'release' ? COPY.released(reward.xp) : COPY.sold(reward.coins));
      controller.next();
    },
    [controller, showToast, tracker],
  );

  const onFightFrames = useCallback(
    (stats: FightFrameStats) => {
      if (showDebug) console.log('TL_FIGHT_FPS ' + JSON.stringify(stats));
    },
    [showDebug],
  );

  const rigFish = pending ?? hudFish;
  const fishing = !idle || pending !== null;

  // The tab bar hides during a cast, bite, fight or result card (design §4).
  useEffect(() => {
    useGameStore.getState().setFishingBusy(focused && fishing);
  }, [focused, fishing]);
  useEffect(() => () => useGameStore.getState().setFishingBusy(false), []);

  // Today's Lake mode: the chip over the lake, and the end-of-day message once the dock is idle again.
  const day = useDayKey();
  const lakeMode = useGameStore((s) => s.lakeMode);
  const used = useGameStore((s) => (s.todaysLake.dateKey === day ? s.todaysLake.attempts.length : 0));
  const dailyLake = lakeMode === 'daily' && !tutorialNext ? lakeFor(day) : null;
  // Once the tab bar is in play (after the tutorial catch), the cast ring sits above it, and stays
  // put when the bar hides mid-cast.
  const hudBottom = insets.bottom + (hydrated && !tutorialNext ? TAB_BAR_HEIGHT : 0);

  const showing = pending !== null;
  // The canvas subtree only changes with these; coin, toast and HUD updates don't touch the R3F tree.
  const scene = useMemo(
    () => (
      <LakeCanvas
        background={palette.sky}
        focused={focused}
        remountFlag={() => getRepos().config.get('canvas_remount_on_resume')}
        onResume={({ remounted }) => {
          if (showDebug) console.log('TL_RESUME ' + JSON.stringify({ remounted, frames: frameStats.framesTotal }));
        }}
      >
        <LakeScene palette={palette} orbit={false} />
        <FishingRig runtime={controller} fish={rigFish} showing={showing} onFightFrames={showDebug ? onFightFrames : undefined} />
      </LakeCanvas>
    ),
    [palette, focused, showDebug, controller, rigFish, showing, onFightFrames],
  );

  return (
    <View style={[styles.root, { backgroundColor: palette.sky }]}>
      {scene}

      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        {!fishing && !dailyLake && !dailyDoneLine && <Text style={styles.title}>Trophy Lake</Text>}
        {!fishing && !dailyLake && dailyDoneLine && (
          <Text style={styles.doneBanner} testID="lake-daily-done">
            {dailyDoneLine}
          </Text>
        )}
        {!fishing && dailyLake && (
          <View style={styles.dailyChip} testID="lake-daily-chip">
            <Text style={styles.dailyText}>{TODAY_COPY.lakeChip(lakeTitle(dailyLake), Math.min(used + 1, ECONOMY_ATTEMPTS), ECONOMY_ATTEMPTS)}</Text>
            <Pressable onPress={() => useGameStore.getState().setLakeMode('free')} style={styles.freeButton} accessibilityRole="button" testID="lake-free-fishing">
              <Text style={styles.freeText}>{TODAY_COPY.freeFishing}</Text>
            </Pressable>
          </View>
        )}
        <Text testID="home-coins" style={styles.coins}>
          {coins} coins
        </Text>
      </View>

      <FishingHudConnected
        backEnabled={focused}
        onBackOnCard={() => showToast(firstCatch ? COPY.backOnFirstCard : COPY.backOnCard)}
        controller={controller}
        pending={pending}
        rewardFor={rewardFor}
        onChoice={onChoice}
        toast={toast}
        firstCatch={firstCatch}
        tutorialNext={tutorialNext}
        bottomInset={hudBottom}
      />

      {showDebug && (
        <View style={[styles.debugWrap, { top: insets.top + 64 }]} pointerEvents="box-none">
          <FpsHud />
          <Link href="/debug" style={[styles.debug, { color: palette.wood }]} testID="home-debug-link">
            Debug
          </Link>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  title: { fontSize: 30, fontWeight: '800', color: colors.ink },
  coins: { fontSize: 16, fontWeight: '700', color: colors.ink, marginTop: 4 },
  doneBanner: { fontSize: 16, fontWeight: '800', color: colors.ink, backgroundColor: colors.paper, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginHorizontal: 12, overflow: 'hidden', textAlign: 'center' },
  dailyChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.paper, borderRadius: 24, borderWidth: 2, borderColor: colors.ember, paddingLeft: 14, marginHorizontal: 12 },
  dailyText: { flexShrink: 1, fontSize: 14, fontWeight: '800', color: colors.ink },
  freeButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
  freeText: { fontSize: 14, fontWeight: '800', color: colors.lake, textDecorationLine: 'underline' },
  debugWrap: { position: 'absolute', left: 8, maxWidth: 230 },
  debug: { marginTop: 4, fontSize: 14, textDecorationLine: 'underline' },
});
