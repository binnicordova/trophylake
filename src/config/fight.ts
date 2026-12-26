// Tension-reel tuning (spec §3: "a short, forgiving tension reel ... each species fights a little
// differently"). Every reel number lives here; the model is src/game/reel. Gear effects (zone
// width, reel speed, line grace) live in src/config/economy.ts and reach the reel as `ReelGear`.
//
// Tension runs 0 → 1. Holding the reel button raises it, letting go lowers it, and the fish adds
// its pull on top. Reeling while the tension is inside the green zone brings the fish in.

/** How one species fights. Rates are in tension units (the whole bar is 1) per second. */
export interface FightProfile {
  /** Steady pull the fish adds to the tension. Keep it below `REEL.fallPerSec`. */
  pull: number;
  /** Mean seconds from one run (a burst of pulling) to the next. */
  runEverySec: number;
  /** Extra pull during a run. */
  runPull: number;
  /** Mean length of a run, seconds. */
  runSec: number;
  /** Progress the fish takes back per second of a run (line going out), 0–1 of the reel. */
  runStrip: number;
  /** Seconds with the line inside the zone to land a median-size fish at reel speed 1. */
  landSec: number;
  /** How far the green zone wanders up and down, as a fraction of the bar (0 = it stays put). */
  zoneDrift: number;
}

export const REEL = {
  /** Tension rise per second while the player holds the reel button. */
  risePerSec: 0.45,
  /** Tension fall per second while the player lets go. About matches a big fish's pull plus a run. */
  fallPerSec: 0.6,
  /** Centre and half-width of the green zone at tier-0 gear. The rod adds half its zone bonus. */
  zoneCenter: 0.55,
  zoneHalfWidth: 0.14,
  /** Seconds the zone takes to drift down and back up. */
  zoneDriftPeriodSec: 4,
  /** Seconds out of the zone drain this many times faster once the tension is back in it. */
  graceRecoverRate: 2,
  /** A run is announced this long before it starts, so the UI can shake and buzz. */
  runWarningSec: 0.45,
  /** The first run never starts before this, so the player can find the zone. */
  firstRunAfterSec: 1.5,
  /** After this the fish is tired: no more runs, so every fight can end. */
  tiredAfterSec: 30,
  /** Bigger fish (higher size quantile q) pull harder and take longer: × (base + span × q). */
  sizePullBase: 0.85,
  sizePullSpan: 0.3,
  sizeLandBase: 0.8,
  sizeLandSpan: 0.5,
  /** Each run's pull is the profile's runPull × size scale × a seeded jitter in this range. */
  runPullJitter: [0.85, 1.15],
  /**
   * The tutorial catch can't escape, and it lands whatever the player does: out of the zone it
   * still comes in at `outOfZoneRate` of the reel speed, and never slower than landing in
   * `maxIdleSec`. The rest makes it easy as well.
   */
  assist: { zoneHalfWidthBonus: 0.08, runPullScale: 0.5, landScale: 0.75, outOfZoneRate: 0.25, maxIdleSec: 20 },
  /** The model integrates in steps no longer than this, so 30, 60 and 120 fps play the same. */
  maxStepSec: 1 / 120,
  /** A longer frame (a stall, the app coming back) only advances the fight this much. */
  maxFrameSec: 0.1,
} as const;

/** Season 1 species. Ids match src/game/fish/species.ts. */
export const FIGHT_PROFILES: Readonly<Record<string, FightProfile>> = {
  // Small and quick: short, light runs. The friendliest fight.
  bluegill: { pull: 0.04, runEverySec: 3.5, runPull: 0.3, runSec: 0.6, runStrip: 0.02, landSec: 6, zoneDrift: 0 },
  // A bit stubborn, with a gently wandering zone.
  yellow_perch: { pull: 0.05, runEverySec: 3.2, runPull: 0.35, runSec: 0.7, runStrip: 0.025, landSec: 7, zoneDrift: 0.03 },
  // Big head-shaking runs.
  largemouth_bass: { pull: 0.08, runEverySec: 2.8, runPull: 0.38, runSec: 0.9, runStrip: 0.03, landSec: 9, zoneDrift: 0.04 },
  // Lively: frequent short runs and a zone that won't sit still.
  rainbow_trout: { pull: 0.06, runEverySec: 2.2, runPull: 0.38, runSec: 0.6, runStrip: 0.025, landSec: 8, zoneDrift: 0.07 },
  // Heavy: a strong steady pull and long, slow runs.
  channel_catfish: { pull: 0.12, runEverySec: 4.2, runPull: 0.34, runSec: 1.6, runStrip: 0.035, landSec: 11, zoneDrift: 0.02 },
};

/** For a species without its own profile (e.g. a future season's fish before its tuning lands). */
export const DEFAULT_FIGHT_PROFILE: FightProfile = FIGHT_PROFILES.yellow_perch as FightProfile;

const FIELDS: readonly (keyof FightProfile)[] = ['pull', 'runEverySec', 'runPull', 'runSec', 'runStrip', 'landSec', 'zoneDrift'];

/**
 * Limits that keep every fight winnable, whatever a remote payload says. `runPull` is also capped
 * by `maxRunPull(pull)`. The reel test plays the hardest profile these allow, at the biggest size.
 */
export const FIGHT_LIMITS: Readonly<Record<keyof FightProfile, readonly [number, number]>> = {
  pull: [0, 0.13],
  runEverySec: [2.2, 20],
  runPull: [0, 0.42],
  runSec: [0.1, 1.6],
  runStrip: [0, 0.035],
  landSec: [2, 11],
  zoneDrift: [0, 0.08],
};

const MAX_SIZE_SCALE = REEL.sizePullBase + REEL.sizePullSpan;

/**
 * The strongest run a fish with this steady pull may have: at the biggest size and the top of the
 * jitter, pull + run still doesn't beat letting go, so a run can never drag the line tight.
 */
export function maxRunPull(pull: number): number {
  return Math.max(0, (REEL.fallPerSec - pull * MAX_SIZE_SCALE) / (MAX_SIZE_SCALE * REEL.runPullJitter[1]));
}

const isValid = (field: keyof FightProfile, v: unknown): v is number => {
  const [min, max] = FIGHT_LIMITS[field];
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
};

/**
 * Applies remote overrides (the `fight` block of `season_config_json`, so a new season's species
 * can ship as data). Each override is `{ [speciesId]: Partial<FightProfile> }`. Out-of-range or
 * unknown fields are ignored, so a bad payload can never make a fight unwinnable.
 */
export function resolveFightProfiles(overrides?: unknown): Record<string, FightProfile> {
  const out: Record<string, FightProfile> = {};
  for (const [id, p] of Object.entries(FIGHT_PROFILES)) out[id] = { ...p };
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return out;
  for (const [id, raw] of Object.entries(overrides as Record<string, unknown>)) {
    // Assigning `out.__proto__` would replace the map's prototype instead of adding a species.
    if (id === '__proto__' || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const base = Object.prototype.hasOwnProperty.call(out, id) ? (out[id] as FightProfile) : DEFAULT_FIGHT_PROFILE;
    const profile: FightProfile = { ...base };
    for (const field of FIELDS) {
      const v = (raw as Record<string, unknown>)[field];
      if (isValid(field, v)) profile[field] = v;
    }
    profile.runPull = Math.min(profile.runPull, maxRunPull(profile.pull));
    out[id] = profile;
  }
  return out;
}

export function fightProfileFor(speciesId: string, profiles: Readonly<Record<string, FightProfile>> = FIGHT_PROFILES): FightProfile {
  return Object.prototype.hasOwnProperty.call(profiles, speciesId) ? (profiles[speciesId] as FightProfile) : DEFAULT_FIGHT_PROFILE;
}
