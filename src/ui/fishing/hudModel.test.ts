import { generateFish, type Fish } from '../../game/fish';
import { backTarget, barBands, choicesStacked, COPY, fishDisplayName, formatLength, formatWeight, formatWeightKg, NEEDLE_BADGE, RARITY_CHIPS, rarityChipText, REEL_HEADER } from './hudModel';

const withGenes = (fish: Fish, genes: Partial<Fish['genes']>): Fish => ({ ...fish, genes: { ...fish.genes, ...genes } });

describe('fish names (design §3: [Morph or Pattern] Species)', () => {
  const trout = generateFish(7, 'rainbow_trout');

  it('adds no prefix for a plain fish', () => {
    expect(fishDisplayName(withGenes(trout, { pattern: 'plain', morph: null }))).toBe('Rainbow Trout');
    expect(rarityChipText({ ...withGenes(trout, { pattern: 'plain', morph: null }), rarity: 'common' })).toBe('Common');
  });

  it('names the pattern, and a morph wins over it', () => {
    const ember = withGenes(trout, { pattern: 'ember_spotted', morph: null });
    expect(fishDisplayName(ember)).toBe('Ember-spotted Rainbow Trout');
    expect(rarityChipText({ ...ember, rarity: 'rare' })).toBe('Rare · Ember-spotted');
    expect(fishDisplayName(withGenes(trout, { pattern: 'tiger', morph: 'golden' }))).toBe('Golden Rainbow Trout');
  });

  it('never shows a raw id for an unknown species', () => {
    expect(fishDisplayName({ speciesId: 'dusk_carp', genes: { ...trout.genes, pattern: 'plain', morph: null } })).toBe('Dusk carp');
  });
});

describe('units', () => {
  it('writes weights as lb and oz', () => {
    expect(formatWeight(6.06)).toBe('6 lb 1 oz');
    expect(formatWeight(2.99)).toBe('3 lb');
    expect(formatWeightKg(6)).toBe('2.72 kg');
    expect(formatWeightKg(0.1)).toBe('0.05 kg');
    expect(formatWeightKg(Number.NaN)).toBe('0.00 kg');
    expect(formatWeight(4)).toBe('4 lb');
    expect(formatWeight(0.3)).toBe('5 oz');
    expect(formatWeight(0.01)).toBe('1 oz');
  });

  it('writes lengths in inches (0.1) and centimetres', () => {
    expect(formatLength(46.5)).toEqual({ inches: '18.3 in', cm: '46.5 cm' });
    expect(formatLength(Number.NaN)).toEqual({ inches: '0.0 in', cm: '0.0 cm' });
  });
});

describe('tension bar', () => {
  it('lays the four bands out left to right without gaps', () => {
    const b = barBands(0.41, 0.69);
    expect(b.slack).toEqual([0, 0.41]);
    expect(b.sweet).toEqual([0.41, 0.69]);
    expect(b.easy[0]).toBe(0.69);
    expect(b.easy[1]).toBe(b.snap[0]);
    expect(b.snap[0]).toBeGreaterThan(0.69);
    expect(b.snap[1]).toBe(1);
    // Out-of-range zones clamp instead of drawing backwards.
    const bad = barBands(0.8, 0.2);
    expect(bad.sweet[1]).toBeGreaterThanOrEqual(bad.sweet[0]);
  });

  it('is colour-blind safe: every zone has its own badge glyph and words', () => {
    expect(new Set(Object.values(NEEDLE_BADGE)).size).toBe(3);
    expect(new Set(Object.values(REEL_HEADER)).size).toBe(3);
    expect(new Set(Object.values(RARITY_CHIPS).map((c) => c.glyph)).size).toBe(4);
    expect(Object.values(RARITY_CHIPS).map((c) => c.pips)).toEqual([1, 2, 3, 4]);
  });
});

describe('Android Back on the lake (AIN-128)', () => {
  it('stays on the result card whatever the loop phase says', () => {
    for (const phase of ['idle', 'landed', 'fighting'] as const) expect(backTarget(true, phase)).toBe('card');
  });

  it('is swallowed from the cast to the end-of-cast message', () => {
    for (const phase of ['casting', 'waiting', 'bite', 'fighting', 'landed', 'escaped', 'missed'] as const) expect(backTarget(false, phase)).toBe('loop');
  });

  it('leaves the idle dock to Android (the app goes to the background)', () => {
    expect(backTarget(false, 'idle')).toBeNull();
  });

  it('tells the player why the card stayed', () => {
    expect(COPY.backOnCard).toBe('Keep, release or sell it to fish on.');
    expect(COPY.backOnFirstCard).toBe('Keep & mount your first trophy to fish on.');
  });
});

describe('result card at large system fonts (AIN-187)', () => {
  it('keeps the buttons in a row at default size and stacks them from 1.1x', () => {
    expect(choicesStacked(1)).toBe(false);
    expect(choicesStacked(1.1)).toBe(true);
    expect(choicesStacked(1.15)).toBe(true);
    expect(choicesStacked(2)).toBe(true);
  });
  it("doesn't send players to the cabin wall before it exists", () => {
    expect(COPY.mounted).toBe('Mounted! Your cabin wall is coming soon.');
  });
});
