import {analyzeHazards, findHazards, ingredientCandidates, splitIngredients, HAZARD_SOURCES} from '../src/analysis/hazards';
import {analyzeProduct} from '../src/analysis';
import {assessForList} from '../src/utils/listScanCheck';
import {DEFAULT_PREFERENCES} from '../src/types/preferences';
import {ProductRecord} from '../src/types/product';

function product(ingredientsText: string, over: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: '1',
    name: 'Test cream',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText,
    source: 'openbeautyfacts',
    gtin: '0000000000003',
    category: 'personal_care',
    categoryTags: [],
    additives: [],
    labels: [],
    ingredientsAnalysis: [],
    novaGroup: null,
    packaging: [],
    nutrition: null,
    completeness: {hasIngredients: !!ingredientsText, hasAllergenTags: false, hasNutrition: false, hasPackaging: false, sourceScore: null},
    sourceUpdatedAt: null,
    fetchedAt: '2026-12-02T00:00:00.000Z',
    ...over,
  };
}

describe('ingredient splitting', () => {
  it('splits outside parentheses and keeps commas between digits', () => {
    expect(splitIngredients('Aqua (Water, Eau), 1,4-Dioxane; Glycerin\nParfum')).toEqual([
      'Aqua (Water, Eau)',
      '1,4-Dioxane',
      'Glycerin',
      'Parfum',
    ]);
  });

  it('produces whole, outside and inner candidates without percentages', () => {
    expect(ingredientCandidates('Aqua (Water), 2% Salicylic Acid')).toEqual(
      expect.arrayContaining(['aqua (water)', 'aqua', 'water', 'salicylic acid']),
    );
  });
});

describe('hazard matching (real EU CosIng data)', () => {
  it('has the EU sources with dates', () => {
    expect(HAZARD_SOURCES.map(s => s.id)).toEqual(expect.arrayContaining(['eu_annex_ii', 'eu_annex_iii', 'eu_annex_v']));
    expect(HAZARD_SOURCES.every(s => s.updated)).toBe(true);
  });

  it('flags a banned carcinogen as an alert, with its classification and source', () => {
    const s = analyzeHazards(product('Aqua, Glycerin, Hydroquinone, Triclosan'))!;
    expect(s.level).toBe('alert');
    expect(s.status).toBe('documented');
    const banned = s.findings.find(f => f.title === 'Banned in EU cosmetics: 1,4-Dihydroxybenzene (Hydroquinone), with the exception of entry 14 in Annex III');
    expect(banned?.level).toBe('alert');
    expect(banned?.detail).toMatch(/carcinogenic \(category 2\)/);
    expect(banned?.detail).toMatch(/describes the substance, not the amount/);
    expect(banned?.source?.name).toMatch(/Annex II/);
    expect(s.findings.map(f => f.title)).toEqual(expect.arrayContaining(['EU-regulated preservative: Triclosan']));
  });

  it('matches by CAS number printed on a label', () => {
    expect(findHazards(product('Water, CAS 123-31-9')).map(m => m.entry.source)).toContain('eu_annex_ii');
  });

  it('never matches partial names', () => {
    expect(findHazards(product('Aqua, Hydroquinone Glucoside Extract, Formaldehyde-free preservative'))).toEqual([]);
  });

  it('applies EU cosmetics lists only to personal care', () => {
    expect(findHazards(product('Hydroquinone', {category: 'food'}))).toEqual([]);
    expect(findHazards(product('Hydroquinone', {category: 'household'}))).toEqual([]);
  });

  it('reports "no listed ingredients" without implying safety, and missing data as insufficient', () => {
    expect(analyzeHazards(product('Aqua, Glycerin, Cetearyl Alcohol'))).toMatchObject({
      status: 'reviewed_no_concern',
      summary: expect.stringMatching(/^No ingredients found on the lists checked/),
    });
    expect(analyzeHazards(product(''))?.status).toBe('insufficient_information');
  });

  it('appears in Product Insights for personal care', () => {
    const ids = analyzeProduct(product('Aqua, Hydroquinone'), [], DEFAULT_PREFERENCES).sections.map(s => s.id);
    expect(ids).toContain('hazards');
  });
});

describe('warnings first: scan to list', () => {
  it('does not auto-add a product with an alert-level hazard', () => {
    const a = assessForList(product('Aqua, Hydroquinone'), [], null);
    expect(a.verdict).toBe('warn');
    expect(a.reasons[0]).toMatch(/^On a hazard list: 1,4-Dihydroxybenzene/);
  });

  it('still auto-adds when only EU usage limits apply', () => {
    expect(assessForList(product('Aqua, Triclosan'), [], null).verdict).toBe('add');
  });
});

describe('California Prop 65 (real OEHHA list)', () => {
  it('is loaded with its publication date', () => {
    expect(HAZARD_SOURCES.find(s => s.id === 'prop65')?.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('flags an unqualified listing as an alert with readable toxicity wording', () => {
    const s = analyzeHazards(product('Water, Acrylamide', {category: 'household'}))!;
    const f = s.findings.find(x => x.title === 'California Prop 65: Acrylamide');
    expect(f?.level).toBe('alert');
    expect(f?.detail).toMatch(/to cause (cancer|developmental toxicity and male reproductive toxicity)\./);
  });

  it('shows form-specific listings as cautions with the qualifier', () => {
    const f = findHazards(product('Aqua, Titanium Dioxide', {category: 'household'})).find(m => m.entry.source === 'prop65');
    expect(f?.entry.level).toBe('caution');
    expect(f?.entry.qualifier).toMatch(/airborne/);
  });

  it('does not flag aloe vera or silica from comma-containing official names (false-alarm regression)', () => {
    const hits = findHazards(product('Aqua, Aloe Vera, Silica, Glycerin', {category: 'household'}));
    expect(hits.filter(h => h.entry.source === 'prop65')).toEqual([]);
  });

  it('applies to food too', () => {
    expect(analyzeHazards(product('Potatoes, Acrylamide', {category: 'food'}))?.level).toBe('alert');
  });
});
