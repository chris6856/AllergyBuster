import {computeGlance} from '../src/analysis/glance';
import {analyzeProduct} from '../src/analysis';
import {comparableCategories, rankAlternatives} from '../src/utils/alternatives';
import {DEFAULT_PREFERENCES} from '../src/types/preferences';
import {ProductRecord} from '../src/types/product';

const product = (over: Partial<ProductRecord>): ProductRecord =>
  ({
    id: over.gtin ?? '1',
    name: 'Cheddar',
    brand: '',
    allergens: {declared: ['Milk'], traces: []},
    ingredientsText: 'cultured milk, salt, enzymes',
    source: 'openfoodfacts',
    gtin: '0000000000017',
    category: 'food',
    categoryTags: ['en:dairies', 'en:cheeses', 'en:cheddar-cheese', 'en:grated-cheese'],
    additives: [],
    labels: [],
    ingredientsAnalysis: [],
    novaGroup: 3,
    packaging: [],
    nutrition: null,
    completeness: {hasIngredients: true, hasAllergenTags: true, hasNutrition: false, hasPackaging: false, sourceScore: null},
    sourceUpdatedAt: null,
    fetchedAt: '2026-12-04T00:00:00.000Z',
    ...over,
  }) as ProductRecord;

// Ingredient lists from real Open Food Facts records (2026-12-04).
const SARGENTO_SHREDDED = product({
  gtin: '0046100400517',
  name: 'Mild Cheddar Shredded',
  brand: 'Sargento',
  ingredientsText:
    'cheddar cheese [pasteurized milk, cheese culture, salt, enzymes, annatto (vegetable color)], potato starch (to prevent caking), powdered cellulose (to prevent caking), natamycin (a natural mold inhibitor),',
  additives: ['en:e160b', 'en:e235', 'en:e460', 'en:e460ii'],
  novaGroup: 4,
});
const TILLAMOOK_SHARP = product({gtin: '0072830000956', name: 'Sharp White Cheddar', brand: 'Tillamook', ingredientsText: 'Cultured milk, salt, enzymes.', novaGroup: 3});
const TILLAMOOK_MEDIUM = product({gtin: '0072830005517', name: 'Medium Cheddar', brand: 'Tillamook', ingredientsText: 'CULTURED MILK, SALT, ENZYMES, ANNATTO (COLOR).', novaGroup: 4});
const CABOT = product({gtin: '0078354708439', name: 'Cheddar Cheese', brand: 'Cabot', ingredientsText: 'Fresh pasteurized milk, cheese cultures, salt, enzymes.', novaGroup: 3});
const WITH_SOY = product({gtin: '0000000000024', name: 'Cheddar blend', ingredientsText: 'milk, salt, enzymes', allergens: {declared: ['Milk'], traces: ['Soy']}, novaGroup: 3});
const NO_INGREDIENTS = product({gtin: '0000000000031', ingredientsText: '', completeness: {...product({}).completeness, hasIngredients: false}});

const glanceFor = (p: ProductRecord, profile: string[] = [], prefs = DEFAULT_PREFERENCES, recalls = []) =>
  computeGlance(p, analyzeProduct(p, profile, prefs).sections, {recalls});

describe('at a glance', () => {
  it('shredded cheese is amber for its additives and processing, not red', () => {
    const g = glanceFor(SARGENTO_SHREDDED);
    expect(g.level).toBe('amber');
    expect(g.title).toBe('Check before you buy');
    expect(g.reasons).toContain('3 additives: Annatto, Natamycin, Powdered cellulose');
    expect(g.reasons).toContain('Ultra-processed (NOVA group 4)');
  });

  it('block cheese with no additives is green', () => {
    expect(glanceFor(TILLAMOOK_SHARP).level).toBe('green');
  });

  it('is red for the user\'s allergen or a recall', () => {
    expect(glanceFor(TILLAMOOK_SHARP, ['Milk']).level).toBe('red');
    const recalled = computeGlance(TILLAMOOK_SHARP, analyzeProduct(TILLAMOOK_SHARP, [], DEFAULT_PREFERENCES).sections, {
      recalls: [{id: 'F-1', classification: 'Class I', reason: 'Listeria'}],
    });
    expect([recalled.level, recalled.reasons[0]]).toEqual(['red', 'FDA recall (Class I): Listeria']);
  });

  it("is amber when it may contain the user's allergen, but not for allergens they don't have", () => {
    const traces = {...TILLAMOOK_SHARP, allergens: {declared: ['Milk'], traces: ['Peanuts']}};
    expect(glanceFor(traces, ['Peanuts'])).toMatchObject({level: 'amber', reasons: ['May contain your allergens: Peanuts']});
    expect(glanceFor(traces, ['Sesame']).level).toBe('green');
  });

  it('is grey without ingredient information', () => {
    expect(glanceFor(NO_INGREDIENTS).level).toBe('grey');
  });

  it("doesn't count additives when the user turned additive highlighting off", () => {
    const g = glanceFor({...SARGENTO_SHREDDED, novaGroup: 3}, [], {...DEFAULT_PREFERENCES, additives: false, gmo: false});
    expect(g.level).toBe('green');
  });
});

describe('simpler alternatives', () => {
  it('compares by what the product is before its form (cheddar before grated cheese)', () => {
    expect(comparableCategories(SARGENTO_SHREDDED)).toEqual(['en:cheddar-cheese', 'en:cheeses']);
    expect(comparableCategories(SARGENTO_SHREDDED, 3)).toEqual(['en:cheddar-cheese', 'en:cheeses', 'en:grated-cheese']);
  });

  it('ranks block cheddars above the shredded one, saying exactly why', () => {
    const alts = rankAlternatives(SARGENTO_SHREDDED, [TILLAMOOK_MEDIUM, CABOT, TILLAMOOK_SHARP, SARGENTO_SHREDDED], []);
    expect(alts.map(a => [a.record.brand, a.reasons])).toEqual([
      ['Cabot', ['No additives (this one has 3)', 'Less processed (NOVA 3 vs 4)']],
      ['Tillamook', ['No additives (this one has 3)', 'Less processed (NOVA 3 vs 4)']],
      ['Tillamook', ['1 additive (this one has 3)']],
    ]);
  });

  it('never suggests a product with the user\'s allergens, including "may contain"', () => {
    const alts = rankAlternatives(SARGENTO_SHREDDED, [WITH_SOY, CABOT], ['Soy']);
    expect(alts.map(a => a.record.brand)).toEqual(['Cabot']);
  });

  it('skips products without an ingredient list or that are no better', () => {
    expect(rankAlternatives(TILLAMOOK_SHARP, [NO_INGREDIENTS, CABOT, TILLAMOOK_MEDIUM], [])).toEqual([]);
  });

  it("lists the user's approved products first", () => {
    const alts = rankAlternatives(SARGENTO_SHREDDED, [CABOT], [], [TILLAMOOK_SHARP]);
    expect(alts.map(a => [a.record.brand, a.yours])).toEqual([
      ['Tillamook', true],
      ['Cabot', false],
    ]);
  });
});
