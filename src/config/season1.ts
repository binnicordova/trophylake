import type { SeasonConfig } from '../data/SeasonRepo';

// Season 1 ships in the binary; later seasons arrive as `season_config_json` (spec §3).
// Palette colours follow the AIN-65 spike lake. The Product Designer owns the final values.
export const SEASON_1: SeasonConfig = {
  id: 's1',
  name: 'Golden Hour Lake',
  startsAt: '2027-01-01',
  endsAt: '2027-01-31',
  water: 'lake',
  palette: {
    colors: ['#2f8fb5', '#5ec3d9', '#e9d8a6', '#6aa84f', '#3d7a3a', '#8b5a2b', '#f4a259', '#fdf0d5'],
  },
  speciesIds: ['bluegill', 'largemouth_bass', 'yellow_perch', 'rainbow_trout', 'channel_catfish'],
};
