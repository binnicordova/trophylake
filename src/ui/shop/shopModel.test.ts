import { resolveEconomy } from '../../config/economy';
import { gearButtonLabel, gearRows } from './shopModel';

const e = resolveEconomy();
const fresh = { rod: 0, reel: 0, line: 0, lure: 0, boat: 0 };

describe('gearRows', () => {
  it('lists every slot with the next tier price in coins', () => {
    const rows = gearRows(fresh, 50, e);
    expect(rows.map((r) => r.slot)).toEqual(['rod', 'reel', 'line', 'lure', 'boat']);
    expect(rows[0]).toMatchObject({ name: 'Rod', tier: 1, tiers: 6, cost: 120, affordable: false });
    expect(gearButtonLabel(rows[0]!)).toBe('120 coins');
  });

  it('is affordable once the player has the coins', () => {
    expect(gearRows(fresh, 120, e)[2]).toMatchObject({ slot: 'line', affordable: true });
  });

  it('shows Maxed at the top tier', () => {
    const row = gearRows({ ...fresh, reel: 5 }, 1_000_000, e)[1]!;
    expect(row).toMatchObject({ tier: 6, cost: undefined, affordable: false });
    expect(gearButtonLabel(row)).toBe('Maxed');
  });
});
