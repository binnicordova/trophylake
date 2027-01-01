// Bundled defaults for every remote config key (spec §8). The app must work offline on these alone.
export const REMOTE_DEFAULTS = {
  starter_offer_enabled: true,
  /**
   * Kill-switch for real in-app purchases (v1.0.1+). Ship `false` in an EAS Update to turn purchases
   * off over the air: offers and Restore hide, no store calls are made, and owned items stay owned.
   */
  purchases_enabled: true,
  /**
   * Player level at which the starter offer may first show. 1 = as soon as first_session_complete fires.
   * The 72 h window still runs from first_session_complete, so a player who reaches a higher level after
   * the window has closed never gets the auto-show, only the Shop card.
   */
  starter_trigger_level: 1,
  starter_price_usd: 4.99,
  starter_variant: 'a',
  season_id: 's1',
  /** JSON string (under 50 KB). Empty means the bundled Season 1 config. */
  season_config_json: '',
  pass_price_usd: 4.99,
  source_survey_trigger: 'first_session_complete',
  share_prompt_variant: 'a',
  /** Insurance from the AIN-65 spike: remount the GL canvas when the app returns to the foreground. */
  canvas_remount_on_resume: false,
  /** Turns the QA/Maestro debug bridge on in release builds. Always on in __DEV__. */
  debug_bridge_enabled: false,
} as const;

type Widen<T> = T extends boolean ? boolean : T extends number ? number : T extends string ? string : T;

export type RemoteConfigValues = { -readonly [K in keyof typeof REMOTE_DEFAULTS]: Widen<(typeof REMOTE_DEFAULTS)[K]> };
export type RemoteConfigKey = keyof RemoteConfigValues;

export const SEASON_CONFIG_MAX_BYTES = 50 * 1024;
