import {analyzeAdditives} from '../src/analysis/additives';
import {ADDITIVE_EVERYDAY, everydayFor} from '../src/analysis/additiveNotes';
import {lookupAdditive} from '../src/analysis/additives';
import {ProductRecord} from '../src/types/product';

const product = (over: Partial<ProductRecord>): ProductRecord =>
  ({
    id: '1',
    name: 'Test',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText: 'water',
    source: 'openfoodfacts',
    gtin: '0000000000017',
    category: 'food',
    categoryTags: [],
    additives: [],
    labels: [],
    ingredientsAnalysis: [],
    novaGroup: null,
    packaging: [],
    nutrition: null,
    completeness: {hasIngredients: true, hasAllergenTags: false, hasNutrition: false, hasPackaging: false, sourceScore: null},
    sourceUpdatedAt: null,
    fetchedAt: '2026-12-24T00:00:00.000Z',
    ...over,
  }) as ProductRecord;

describe('additives in everyday terms', () => {
  it('every entry is a real additive in the reference data', () => {
    for (const code of Object.keys(ADDITIVE_EVERYDAY)) {
      expect([code, !!lookupAdditive(code)]).toEqual([code, true]);
    }
  });

  it('falls back from a sub-type to its base additive', () => {
    expect(everydayFor('en:e460ii')).toBe(ADDITIVE_EVERYDAY['en:e460']);
    expect(everydayFor('EN:E516')).toMatch(/drywall/);
    expect(everydayFor('en:e300')).toBeUndefined();
  });

  it('adds the everyday line to the finding, plus one note for the section', () => {
    const s = analyzeAdditives(product({additives: ['en:e516', 'en:e330', 'en:e300']}));
    const gypsum = s.findings.find(f => f.id === 'additive-en:e516');
    expect(gypsum?.everyday).toMatch(/gypsum, the same mineral used in drywall/);
    expect(gypsum?.detail).not.toMatch(/drywall/);
    expect(s.findings.find(f => f.id === 'additive-en:e300')?.everyday).toBeUndefined();
    expect(s.findings.filter(f => f.id === 'additive-everyday-note')).toHaveLength(1);
    expect(s.summary).toBe('3 additives explained');
  });

  it('adds no note when no additive has an everyday line', () => {
    const s = analyzeAdditives(product({additives: ['en:e300']}));
    expect(s.findings.some(f => f.id === 'additive-everyday-note')).toBe(false);
  });
});
