import { generateFish, percentileInLake } from '../../game/fish';
import { levelIdFor } from '../../game/rng';
import { CARD_PX, cardView, promptsCard, seasonLabel, SHORT_LINK, STORE_URL, storeLink, STORY_SAFE_FRACTION } from './cardModel';
import { qrPath, QR_QUIET } from './qr';

const DAY = '20270118';
const season = { id: 's1', name: 'Golden Hour Lake' };
const fish = generateFish(7, 'rainbow_trout', { quality: 'trophy' });

describe('cardModel', () => {
  it('uses the spec sizes for posts and Stories, with the Story safe area', () => {
    expect(CARD_PX['4x5']).toEqual({ width: 1080, height: 1350 });
    expect(CARD_PX['9x16']).toEqual({ width: 1080, height: 1920 });
    expect(Math.round(STORY_SAFE_FRACTION * 1920)).toBe(250);
  });

  it('builds the store link with the spec UTM referrer', () => {
    expect(storeLink('trophy_card')).toBe(`${STORE_URL}&referrer=utm_source%3Dshare%26utm_medium%3Dtrophy_card`);
  });

  it('shows the measure as "cm · lb" with tenths', () => {
    const v = cardView(fish, { dateKey: DAY, season });
    expect(v.measure).toMatch(/^\d+\.\d cm · \d+\.\d lb$/);
    expect(v.measure.endsWith(`${(Math.round(fish.weightLb * 10) / 10).toFixed(1)} lb`)).toBe(true);
  });

  it("ranks against today's lake, never against players", () => {
    const v = cardView(fish, { dateKey: DAY, season });
    const p = percentileInLake(fish.weightLb, levelIdFor(DAY));
    expect(v.percentile).toBe(p >= 1 ? `Bigger than ${p}% of fish in today's lake` : null);
    expect(JSON.stringify(v)).not.toMatch(/players/);
  });

  it('labels the season, lake and footer, with the cabin name when there is one', () => {
    const v = cardView(fish, { dateKey: DAY, season });
    expect(v.season).toBe('Season 1 · Golden Hour Lake');
    expect(v.lakeChip).toBe("Today's Lake #18");
    expect(v.footerLeft).toBe('Mon, Jan 18');
    expect(cardView(fish, { dateKey: DAY, season, cabinName: ' Cedar Hollow ' }).footerLeft).toBe('Cedar Hollow · Mon, Jan 18');
    expect(v.shortLinkText).toBe(SHORT_LINK.replace('https://', ''));
    expect(v.qrValue).toBe(storeLink('trophy_card'));
  });

  it('falls back to the season name for an id it cannot number', () => {
    expect(seasonLabel({ id: 'winter', name: 'Frost Hollow' })).toBe('Frost Hollow');
    expect(seasonLabel({ id: 's2', name: 'Frost Hollow' })).toBe('Season 2 · Frost Hollow');
  });

  it('prompts the card for a rare or better fish and the daily trophy only', () => {
    expect(promptsCard({ rarity: 'common' }, false)).toBe(false);
    expect(promptsCard({ rarity: 'uncommon' }, false)).toBe(false);
    expect(promptsCard({ rarity: 'rare' }, false)).toBe(true);
    expect(promptsCard({ rarity: 'legendary' }, false)).toBe(true);
    expect(promptsCard({ rarity: 'common' }, true)).toBe(true);
  });
});

describe('qrPath', () => {
  it('encodes the store link in a QR grid with the 4-module quiet zone', () => {
    const { d, size } = qrPath(storeLink('trophy_card'));
    // A version 8 code (49 modules) at error correction M for this ~130-character link.
    expect(size).toBe(49 + QR_QUIET * 2);
    expect(d.startsWith(`M${QR_QUIET} ${QR_QUIET}h1v1h-1z`)).toBe(true); // the finder pattern's corner
    expect(d).toBe(qrPath(storeLink('trophy_card')).d);
  });
});
