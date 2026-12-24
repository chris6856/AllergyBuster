import {analyzeGmo, gmCropsIn} from '../src/analysis/gmo';
import {ProductRecord} from '../src/types/product';

const product = (over: Partial<ProductRecord>): ProductRecord =>
  ({
    id: '1',
    name: 'Test',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText: 'water, sugar',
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
    fetchedAt: '2026-12-03T00:00:00.000Z',
    ...over,
  }) as ProductRecord;

describe('GM-crop ingredients', () => {
  it('finds crops named on the label, by whole word', () => {
    expect(gmCropsIn('Whole grain corn, sugar, corn syrup, canola oil, soy lecithin, salt')).toEqual(['corn', 'soy', 'canola']);
    expect(gmCropsIn('Sugar (from beet sugar), cottonseed oil')).toEqual(['sugar beet', 'cotton']);
  });

  it("doesn't guess from ambiguous ingredients or words that only contain a crop name", () => {
    expect(gmCropsIn('sugar, dextrose, maltodextrin, vegetable oil, popcorn salt, peppercorns')).toEqual([]);
  });
});

describe('analyzeGmo', () => {
  it('reports possible GM-crop ingredients as information, not a finding of GMO', () => {
    const s = analyzeGmo(product({ingredientsText: 'Corn, soybean oil, salt'}));
    expect(s.level).toBe('info');
    expect(s.status).toBe('insufficient_information');
    expect(s.findings[0].title).toBe('May contain ingredients from GM crops: corn, soy');
    expect(s.findings[0].source?.name).toBe('USDA List of Bioengineered Foods');
  });

  it('documents a bioengineered disclosure in the ingredients or a "contains GMOs" label', () => {
    const disclosed = analyzeGmo(product({ingredientsText: 'Corn, sugar. Contains a bioengineered food ingredient.'}));
    expect([disclosed.level, disclosed.status]).toEqual(['caution', 'documented']);
    expect(disclosed.findings.map(f => f.id)).toEqual(['gmo-disclosed']); // no "may contain" on top of a disclosure
    expect(analyzeGmo(product({labels: ['en:contains-gmos']})).findings[0].id).toBe('gmo-disclosed');
  });

  it('respects non-GMO and organic claims (no "may contain" guesses)', () => {
    const s = analyzeGmo(product({ingredientsText: 'Organic corn, organic soybeans', labels: ['en:organic', 'en:usda-organic', 'en:no-gmos', 'en:non-gmo-project']}));
    expect(s.findings.map(f => f.id)).toEqual(['gmo-claim-none', 'gmo-organic']);
    expect([s.level, s.status]).toEqual(['ok', 'reviewed_no_concern']);
  });

  it('reads "non-GMO" in the ingredient text as the maker claim, not a disclosure', () => {
    const s = analyzeGmo(product({ingredientsText: 'Non-GMO corn, salt'}));
    expect(s.findings.map(f => f.id)).toEqual(['gmo-claim-text']);
    expect(s.level).toBe('ok');
  });

  it('says when there is nothing to report, or nothing to check', () => {
    expect(analyzeGmo(product({})).status).toBe('reviewed_no_concern');
    expect(analyzeGmo(product({ingredientsText: ''})).status).toBe('insufficient_information');
  });
});

describe('bioengineered wording', () => {
  it('reads "bio engineered" with a space, and its negation', () => {
    expect(analyzeGmo(product({ingredientsText: 'Corn, sugar. Contains bio engineered food ingredients.'})).findings[0].id).toBe('gmo-disclosed');
    expect(analyzeGmo(product({ingredientsText: 'Sugar, salt. Not bio engineered.'})).findings.map(f => f.id)).toEqual(['gmo-claim-text']);
  });
});
