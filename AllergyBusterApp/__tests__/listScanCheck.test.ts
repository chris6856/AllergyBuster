import {assessForList} from '../src/utils/listScanCheck';
import {ProductRecord} from '../src/types/product';

function product(over: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: '1',
    name: 'Granola',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText: 'oats, honey',
    source: 'openfoodfacts',
    gtin: '0000000000001',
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
    fetchedAt: '2026-12-01T00:00:00.000Z',
    ...over,
  };
}

describe('assessForList (warnings-first scan to list)', () => {
  it('adds a product with data and no warnings', () => {
    expect(assessForList(product(), ['Peanuts'], null)).toEqual({verdict: 'add', reasons: []});
  });

  it('warns instead of adding when the product contains or may contain the user\'s allergens', () => {
    const a = assessForList(product({allergens: {declared: ['Almonds'], traces: ['Peanuts']}}), ['Tree Nuts', 'Peanuts'], null);
    expect(a.verdict).toBe('warn');
    expect(a.reasons).toEqual(['Contains your allergens: Tree Nuts', 'May contain your allergens: Peanuts']);
  });

  it('ignores allergens that are not in the profile', () => {
    expect(assessForList(product({allergens: {declared: ['Milk'], traces: []}}), ['Peanuts'], null).verdict).toBe('add');
  });

  it('warns for products marked Avoid or Needs review, and for Recheck needed', () => {
    expect(assessForList(product(), [], {status: 'avoid', recheckNeeded: false}).reasons).toEqual(['You marked it "Avoid"']);
    expect(assessForList(product(), [], {status: 'needs_review', recheckNeeded: false}).verdict).toBe('warn');
    expect(assessForList(product(), [], {status: 'approved', recheckNeeded: true}).reasons).toEqual([
      'Ingredients changed since you reviewed it',
    ]);
    expect(assessForList(product(), [], {status: 'approved', recheckNeeded: false}).verdict).toBe('add');
  });

  it('never treats missing ingredient data as clean', () => {
    const none = product({ingredientsText: '', completeness: {...product().completeness, hasIngredients: false}});
    expect(assessForList(none, ['Milk'], null)).toEqual({
      verdict: 'add_with_note',
      reasons: ['No ingredient information yet. Check the label.'],
    });
  });
});
