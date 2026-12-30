// The Shop's gear rows (design §4 screen 10): coin-priced only. Gear is never sold for money (spec §6).
import { GEAR_SLOTS, maxGearTier, nextGearCost, type Economy, type GearSlot } from '../../config/economy';

export const GEAR_LABELS: Record<GearSlot, { name: string; effect: string }> = {
  rod: { name: 'Rod', effect: 'A wider sweet spot' },
  reel: { name: 'Reel', effect: 'Reels in faster' },
  line: { name: 'Line', effect: 'More time out of the zone' },
  lure: { name: 'Lure', effect: 'Quicker bites' },
  boat: { name: 'Boat', effect: 'Deeper water, bigger fish' },
};

export interface GearRow {
  slot: GearSlot;
  name: string;
  effect: string;
  /** 1-based, as shown ("Tier 2 of 6"). */
  tier: number;
  tiers: number;
  /** Coins for the next tier; undefined when maxed. */
  cost: number | undefined;
  affordable: boolean;
}

export function gearRows(gear: Readonly<Record<GearSlot, number>>, coins: number, e: Economy): GearRow[] {
  return GEAR_SLOTS.map((slot) => {
    const cost = nextGearCost(slot, gear[slot], e);
    return {
      slot,
      ...GEAR_LABELS[slot],
      tier: gear[slot] + 1,
      tiers: maxGearTier(slot, e) + 1,
      cost,
      affordable: cost !== undefined && coins >= cost,
    };
  });
}

export const gearButtonLabel = (row: GearRow) => (row.cost === undefined ? 'Maxed' : `${row.cost} coins`);
