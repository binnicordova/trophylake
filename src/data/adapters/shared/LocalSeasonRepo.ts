import type { ConfigRepo } from '../../ConfigRepo';
import type { SeasonConfig, SeasonRepo } from '../../SeasonRepo';
import { SEASON_CONFIG_MAX_BYTES } from '../../../config/remoteDefaults';
import { SEASON_1 } from '../../../config/season1';

const HEX = /^#[0-9a-f]{6}$/i;

/** UTF-8 size of a string. A UTF-16 unit is at least one byte, so `length` is a lower bound. */
const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

/** Validates a `season_config_json` payload. Returns null for anything malformed. */
export function parseSeasonConfig(json: string): SeasonConfig | null {
  if (!json || json.length > SEASON_CONFIG_MAX_BYTES || utf8Bytes(json) > SEASON_CONFIG_MAX_BYTES) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const colors = (s.palette as { colors?: unknown } | undefined)?.colors;
  const ok =
    typeof s.id === 'string' &&
    typeof s.name === 'string' &&
    typeof s.startsAt === 'string' &&
    typeof s.endsAt === 'string' &&
    typeof s.water === 'string' &&
    Array.isArray(colors) &&
    colors.length === 8 &&
    colors.every((c) => typeof c === 'string' && HEX.test(c)) &&
    Array.isArray(s.speciesIds) &&
    s.speciesIds.length > 0 &&
    s.speciesIds.every((id) => typeof id === 'string');
  return ok ? (s as unknown as SeasonConfig) : null;
}

/** Seasons ship as data: remote `season_config_json` when valid, else the bundled Season 1. */
export class LocalSeasonRepo implements SeasonRepo {
  constructor(private readonly config: ConfigRepo) {}

  async current(): Promise<SeasonConfig> {
    return parseSeasonConfig(this.config.get('season_config_json')) ?? SEASON_1;
  }
}
