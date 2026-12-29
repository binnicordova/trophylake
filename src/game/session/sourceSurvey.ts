// "Where did you find us?" (spec §7, design §4 screen 13), pure. Shown once ever, after
// `first_session_complete` (remote config `source_survey_trigger`). The answer is a pick list only.

/** Spec §7's `found_us` values, in the design's order. */
export const FOUND_US = ['play_search', 'play_browse', 'tiktok', 'youtube', 'instagram', 'reddit', 'friend_link', 'friend_told_me', 'other'] as const;
export type FoundUs = (typeof FOUND_US)[number];

export const isFoundUs = (v: unknown): v is FoundUs => typeof v === 'string' && (FOUND_US as readonly string[]).includes(v);

export interface SurveyInputs {
  /** `source_survey_trigger` (ConfigRepo). */
  trigger: string;
  /** When `first_session_complete` fired, or null. */
  completedAt: number | null;
  /** When the survey was shown, or null if it never was. */
  shownAt: number | null;
}

/** `first_session_complete` is the only trigger the app knows; anything else (e.g. `off`) never shows it. */
export function shouldShowSourceSurvey(i: SurveyInputs): boolean {
  if (i.shownAt !== null) return false;
  return i.trigger === 'first_session_complete' && i.completedAt !== null;
}
