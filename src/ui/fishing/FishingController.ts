// Drives the pure fishing loop (src/game/fishing) from the HUD and the scene's clock.
//
// - The scene's FishingRig calls `tick(dt)` every rendered frame, so the loop pauses with the canvas.
// - Per-frame values (tension, zone, progress, cast power) go into Animated values, which update
//   the HUD natively without a React render. React only hears about phase and zone changes, through
//   `subscribe`/`snapshot` (useSyncExternalStore), so the HUD re-renders a few times per cast.
// - Cues become haptics here; a landed fish goes to `deps.onLanded` (the store's one-shot pendingCatch).
import { Animated } from 'react-native';
import type { Fish } from '../../game/fish';
import {
  castLine,
  castTargetFor,
  forceBite,
  hook,
  initialFishingState,
  nextCast,
  reelIn,
  tickFishing,
  type CastTarget,
  type FishingContext,
  type FishingCue,
  type FishingState,
  type Swipe,
} from '../../game/fishing';
import type { FishPhase, ReelState, TensionZone } from '../../game/reel';
import type { FishingRuntime } from '../../scene';
import { markPerf, perfCost, perfMarks } from '../../scene/frameStats';
import { haptic, playCueHaptic } from './haptics';

type HudValue = 'tension' | 'zoneLo' | 'zoneHi' | 'progress';
/**
 * The smallest HUD move worth a `setValue`: about 0.3 px on the bar. The reel ring's `progress`
 * stays JS-driven (an SVG dash the native driver can't run), so it uses a coarser 0.004, about
 * 1 px of the ring.
 */
export const HUD_EPSILON: Readonly<Record<HudValue, number>> = { tension: 0.001, zoneLo: 0.001, zoneHi: 0.001, progress: 0.004 };

export interface HudSnapshot {
  phase: FishingState['phase'];
  /** Only meaningful while fighting. */
  zone: TensionZone;
  fishPhase: FishPhase;
  /** This cast is the tutorial catch. */
  tutorial: boolean;
  /** The fish on the line (bite onward), for the rig's mesh. */
  fish: Fish | null;
  castIndex: number;
}

export interface FishingControllerDeps {
  /** The context for a new cast: gear from the store, and whether it's the tutorial catch. */
  context(): FishingContext;
  /** False while a landed catch still waits on the result card. */
  canCast(): boolean;
  /** False if the store refused the catch: the loop then moves on instead of waiting on a card. */
  onLanded(fish: Fish): boolean | void;
  /** Debug bridge `auto_reel`: a bot reels instead of the player (QA and fps runs). */
  autoReel?(): boolean;
  /** Debug bridge `auto_hook`: a bot hooks every bite on the first frame (QA runs). */
  autoHook?(): boolean;
  /** Every cue, after its haptic (analytics and sfx hook in here later). */
  onCue?(cue: FishingCue, state: FishingState): void;
}

/** The escaped / missed message stays up this long before the next cast. */
export const RESULT_MESSAGE_SEC = 2.6;
/** A light tick every 400 ms while the line strains (design §4). */
const STRAIN_TICK_SEC = 0.4;
/** A double pulse once per excursion when the fish is this close to slipping the hook. */
const SNAP_RISK = 0.6;

export class FishingController implements FishingRuntime {
  state: FishingState = initialFishingState();
  aim: CastTarget | null = null;
  holding = false;

  readonly tension = new Animated.Value(0);
  readonly zoneLo = new Animated.Value(0.41);
  readonly zoneHi = new Animated.Value(0.69);
  readonly progress = new Animated.Value(0);
  readonly power = new Animated.Value(0);
  /** The values last pushed to the HUD, so unchanged or sub-pixel moves skip `setValue`. */
  private hudLast: Record<HudValue, number> = { tension: NaN, zoneLo: NaN, zoneHi: NaN, progress: NaN };

  private ctx: FishingContext;
  private snap: HudSnapshot;
  private listeners = new Set<() => void>();
  private resultAge = 0;
  private strainClock = 0;
  private snapWarned = false;

  constructor(private readonly deps: FishingControllerDeps) {
    this.ctx = deps.context();
    this.snap = this.makeSnapshot();
  }

  // --- useSyncExternalStore ---
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  snapshot = () => this.snap;

  private makeSnapshot(): HudSnapshot {
    const s = this.state;
    return {
      phase: s.phase,
      zone: s.phase === 'fighting' ? s.reel.zone : 'good',
      fishPhase: s.phase === 'fighting' ? s.reel.phase : 'calm',
      tutorial: this.ctx.tutorial,
      fish: 'fish' in s ? s.fish : null,
      castIndex: s.castIndex,
    };
  }

  private publish() {
    const next = this.makeSnapshot();
    const p = this.snap;
    if (
      next.phase === p.phase &&
      next.zone === p.zone &&
      next.fishPhase === p.fishPhase &&
      next.tutorial === p.tutorial &&
      next.fish === p.fish &&
      next.castIndex === p.castIndex
    )
      return;
    markPerf(`publish:${next.phase}/${next.zone}/${next.fishPhase}`);
    this.snap = next;
    this.listeners.forEach((fn) => fn());
  }

  private apply(step: { state: FishingState; cues: FishingCue[] }) {
    this.state = step.state;
    let refused = false;
    for (const cue of step.cues) {
      markPerf(`cue:${cue}`);
      playCueHaptic(cue);
      if (cue === 'landed' && step.state.phase === 'landed' && this.deps.onLanded(step.state.fish) === false) refused = true;
      this.deps.onCue?.(cue, step.state);
    }
    this.publish();
    // Unreachable while canCast checks pendingCatch, but never sit on a 'landed' with no result card.
    if (refused) this.next();
  }

  // --- player input ---
  /** While dragging on the cast ring: the would-be cast (null for a too-short swipe). */
  setAim(swipe: Swipe | null) {
    this.aim = swipe ? castTargetFor(swipe) : null;
    this.power.setValue(this.aim?.power ?? 0);
  }

  cast(swipe: Swipe): boolean {
    this.aim = null;
    this.power.setValue(0);
    if (this.state.phase !== 'idle' || !this.deps.canCast()) return false;
    this.ctx = this.deps.context(); // fixed for the whole cast (gear, tutorial)
    const before = this.state;
    this.apply(castLine(this.state, swipe));
    return this.state !== before;
  }

  hook() {
    this.holding = false; // a finger left down from an earlier fight doesn't count
    this.apply(hook(this.state, this.ctx));
    // Start the HUD from this fight's values, not the last fight's (a landed fish left the ring full).
    if (this.state.phase === 'fighting') this.pushHud(this.state.reel);
  }

  reelIn() {
    this.apply(reelIn(this.state));
  }

  /** Debug bridge: false when there's no line in the water. */
  forceBite(): boolean {
    const step = forceBite(this.state, this.ctx);
    if (!step) return false;
    this.apply(step);
    return true;
  }

  setHolding(holding: boolean) {
    markPerf(holding ? 'press' : 'release');
    this.holding = holding;
  }

  /** After the result card is resolved: ready for the next cast. */
  next() {
    this.state = nextCast(this.state);
    this.publish();
  }

  // --- the clock (FishingRuntime) ---
  tick(dtSec: number) {
    const s = this.state;
    if (s.phase === 'escaped' || s.phase === 'missed') {
      this.resultAge += Math.min(0.1, Math.max(0, dtSec));
      if (this.resultAge >= RESULT_MESSAGE_SEC) this.next();
      return;
    }
    this.resultAge = 0;
    if (s.phase === 'idle' || s.phase === 'landed') return;
    if (s.phase === 'bite' && this.deps.autoHook?.()) {
      this.hook();
      return;
    }
    const holding = s.phase === 'fighting' && this.deps.autoReel?.() ? s.reel.tension < (s.reel.zoneLo + s.reel.zoneHi) / 2 : this.holding;
    this.apply(tickFishing(s, dtSec, holding, this.ctx));
    const now = this.state;
    if (now.phase === 'fighting') {
      const r = now.reel;
      this.pushHud(r);
      this.strainHaptics(r.zone, r.outSec / Math.max(0.01, now.setup.graceSec), dtSec);
    } else if (now.phase === 'landed') {
      this.setHud('progress', 1);
    }
  }

  private pushHud(r: Pick<ReelState, HudValue>) {
    const t0 = perfMarks.on ? performance.now() : 0;
    this.setHud('tension', r.tension);
    this.setHud('zoneLo', r.zoneLo);
    this.setHud('zoneHi', r.zoneHi);
    this.setHud('progress', r.progress);
    if (perfMarks.on) perfCost.hudMs += performance.now() - t0;
  }

  /**
   * `Animated.Value.setValue` re-applies every bound view's props (JS-driven, so on the JS thread)
   * even when the value hasn't changed. Moves under `HUD_EPSILON` (about 0.3 px on the bar) are skipped.
   */
  private setHud(key: HudValue, v: number) {
    const last = this.hudLast[key];
    // Exact repeats always skip; the ends (an empty or full ring) always land.
    if (v === last || (Math.abs(v - last) < HUD_EPSILON[key] && v !== 0 && v !== 1)) return;
    this.hudLast[key] = v;
    this[key].setValue(v);
    if (perfMarks.on) perfCost.hudSets++;
  }

  private strainHaptics(zone: TensionZone, risk: number, dtSec: number) {
    if (zone === 'good') {
      this.strainClock = 0;
      this.snapWarned = false;
      return;
    }
    if (zone === 'tight') {
      this.strainClock += Math.max(0, dtSec);
      if (this.strainClock >= STRAIN_TICK_SEC) {
        this.strainClock = 0;
        haptic('tick');
      }
    }
    if (!this.snapWarned && risk >= SNAP_RISK && !this.ctx.tutorial) {
      this.snapWarned = true;
      haptic('snapRisk');
    }
  }
}
