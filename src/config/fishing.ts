// Cast and bite tuning (spec §3, design §4 screens 02–03). Every number for the fishing loop before
// the fight lives here; the fight itself is src/config/fight.ts. The loop is src/game/fishing.

export const FISHING = {
  cast: {
    /** An upward swipe shorter than this (dp) isn't a cast, so a stray tap never throws the line. */
    minSwipeDp: 40,
    /** An upward swipe this long (dp) or longer is full power. */
    fullSwipeDp: 260,
    /** Where the lure lands, by power 0 → 1, in metres from the rod tip. */
    minDistanceM: 4,
    maxDistanceM: 18,
    /** Sideways drag turns the cast, up to this many radians either way. */
    maxAimRad: 0.5,
    /** Lure flight time by power 0 → 1, seconds. */
    minFlightSec: 0.6,
    maxFlightSec: 1.1,
    /** A full-power cast reaches deeper water: size bias × (1 + this × power). */
    sizeBonusAtFullPower: 0.06,
  },
  bite: {
    /** Seconds from splash to bite, before the lure's bite-wait scale. Seeded per cast. */
    minWaitSec: 4,
    maxWaitSec: 12,
    /** Seconds the player has to tap after the bite cue (design: 900 ms). */
    hookWindowSec: 0.9,
  },
  tutorial: {
    /** The guaranteed first catch: a trophy-quality fish of this species, fought with the reel assist. */
    speciesId: 'largemouth_bass',
    /** Splash to bite on the tutorial cast. */
    biteAfterSec: 2.5,
    /** The tutorial hook window (design: 2 s). A missed tutorial bite comes back instead of escaping. */
    hookWindowSec: 2,
    rebiteAfterSec: 1.5,
  },
  /** Frames longer than this (a stall, the app coming back) only advance the loop this much. */
  maxFrameSec: 0.1,
} as const;
