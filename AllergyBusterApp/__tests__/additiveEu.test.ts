import {analyzeAdditives, lookupAdditive} from '../src/analysis/additives';
import {EU_NOT_ALLOWED} from '../src/analysis/additiveNotes';
import {additivesInText} from '../src/analysis/additiveDetect';
import {computeGlance} from '../src/analysis/glance';
import {ProductRecord} from '../src/types/product';

const product = (over: Partial<ProductRecord>): ProductRecord =>
  ({
    id: '1',
    name: 'Test',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText: 'water',
    source: 'kroger',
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
    fetchedAt: '2026-12-27T00:00:00.000Z',
    ...over,
  }) as ProductRecord;

describe('additives not allowed in EU food', () => {
  it('every entry is a real additive in the reference data', () => {
    for (const code of Object.keys(EU_NOT_ALLOWED)) {
      expect([code, !!lookupAdditive(code)]).toEqual([code, true]);
    }
  });

  it('recognizes U.S. label wording', () => {
    expect(additivesInText('Enriched bromated flour (wheat flour, malted barley flour, potassium bromate), water')).toEqual(['en:e924a']);
    expect(additivesInText('flour, propylparaben (preservative)')).toEqual(['en:e216']);
    expect(additivesInText('wheat flour bleached with benzoyl peroxide')).toEqual(['en:e928']);
    expect(additivesInText('oranges, Citrus Red No. 2')).toEqual(['en:e121']);
    expect(additivesInText('water, brominated vegetable oil')).toEqual(['en:e443']);
    expect(additivesInText('sugar, color (titanium dioxide), azodicarbonamide').sort()).toEqual(['en:e171', 'en:e927a']);
  });

  it('shows the EU line, marks the additive amber and says so in the summary', () => {
    const s = analyzeAdditives(
      product({ingredientsText: 'Enriched flour (potassium bromate), sugar, soy lecithin, citric acid, ascorbic acid'}),
    );
    const bromate = s.findings.find(f => f.id === 'additive-en:e924a');
    expect(bromate?.level).toBe('caution');
    expect(bromate?.euNotAllowed).toMatch(/^Not allowed in food in the EU.*California bans it/);
    expect(bromate?.source?.name).toMatch(/EU Regulation/);
    expect(s.findings[0].id).toBe('additive-en:e924a');
    expect(s.summary).toBe('4 additives, 1 not allowed in EU food');
    expect(s.status).toBe('potential_concern');
    expect(computeGlance(product({}), [s]).level).toBe('amber');
  });

  it('leaves additives the EU allows alone', () => {
    const s = analyzeAdditives(product({ingredientsText: 'oil, BHT, Red 40, citric acid'}));
    expect(s.findings.filter(f => f.euNotAllowed)).toEqual([]);
  });

  it('notes that BVO is no longer allowed in the U.S. either', () => {
    expect(EU_NOT_ALLOWED['en:e443']).toMatch(/revoked its use in U.S. food in 2024/);
  });
});
