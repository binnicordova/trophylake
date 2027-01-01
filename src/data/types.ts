// Plain data shapes shared by the repositories. No vendor types leak out of src/data/adapters.

/** UTC calendar day, `YYYYMMDD` (e.g. `20261225`). Today's Lake and analytics use this key. */
export type DateKey = string;

export type AnalyticsValue = string | number | boolean;
export type AnalyticsParams = Record<string, AnalyticsValue>;

/** One entry in an on-device log buffer (analytics events or crash reports). */
export interface BufferedEntry {
  /** Milliseconds since epoch. */
  at: number;
  name: string;
  params?: AnalyticsParams;
}

/** Fixed by AIN-62 / spec §7. Keep these exactly. */
export type AnalyticsEventName =
  | 'tutorial_begin'
  | 'tutorial_step'
  | 'tutorial_complete'
  | 'first_reward_claimed'
  | 'first_session_complete'
  | 'return_visit'
  | 'level_start'
  | 'level_end'
  | 'loop_complete'
  | 'cosmetic_equipped'
  | 'share_started'
  | 'share_completed'
  | 'invite_opened'
  | 'source_survey_shown'
  | 'source_survey_answered'
  | 'starter_offer_viewed'
  | 'starter_offer_tapped'
  | 'fake_door_response'
  | 'offer_viewed'
  | 'offer_tapped'
  | 'iap_purchase_result'
  | 'iap_restore'
  | 'season_started'
  | 'season_pass_viewed'
  | 'season_pass_tapped'
  | 'season_tier_reached'
  | 'perf_sample';

/** Spec §7 user properties. */
export type UserPropertyName =
  | 'found_us'
  | 'supporter_tier'
  | 'is_payer'
  | 'season_id'
  | 'pass_owner'
  | 'device_tier'
  | 'offer_variant'
  | 'share_bucket';
