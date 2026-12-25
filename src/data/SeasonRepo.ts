export interface SeasonPalette {
  /** Exactly 8 hex colours per water (spec §10), so a new season is a palette swap. */
  colors: readonly [string, string, string, string, string, string, string, string];
}

export interface SeasonConfig {
  id: string;
  name: string;
  /** ISO date (UTC) the season starts and ends. */
  startsAt: string;
  endsAt: string;
  water: string;
  palette: SeasonPalette;
  speciesIds: readonly string[];
}

/** Seasons ship as data (`season_config_json` in remote config), never as a new binary. */
export interface SeasonRepo {
  current(): Promise<SeasonConfig>;
}
