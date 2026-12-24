import {additivesInText, productAdditives} from '../src/analysis/additiveDetect';
import {analyzeAdditives} from '../src/analysis/additives';
import {ProductRecord} from '../src/types/product';

// Real Open Food Facts record: Sargento Mild Cheddar Shredded (0046100400517), 2026-12-04.
const SARGENTO_TEXT =
  'cheddar cheese [pasteurized milk, cheese culture, salt, enzymes, annatto (vegetable color)], potato starch (to prevent caking), powdered cellulose (to prevent caking), natamycin (a natural mold inhibitor),';
const SARGENTO_TAGS = ['en:e160b', 'en:e235', 'en:e460', 'en:e460ii'];

const product = (over: Partial<ProductRecord>): ProductRecord =>
  ({
    id: '1',
    name: 'Test',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText: '',
    source: 'openfoodfacts',
    gtin: '0046100400517',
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
    fetchedAt: '2026-12-04T00:00:00.000Z',
    ...over,
  }) as ProductRecord;

describe('additives in ingredient text', () => {
  it('finds the shredded-cheese additives by name (as on a label photo or Kroger record)', () => {
    expect(additivesInText(SARGENTO_TEXT).sort()).toEqual(['en:e160b', 'en:e235', 'en:e460ii']);
  });

  it('reads "cellulose gum" as cellulose gum, not cellulose', () => {
    expect(additivesInText('water, sugar, cellulose gum, salt')).toEqual(['en:e466']);
  });

  it('understands U.S. label wording', () => {
    expect(additivesInText('Sugar, Red 40, Yellow 6, Blue 1, mono and diglycerides, soy lecithin, BHT (to preserve freshness)').sort()).toEqual(
      ['en:e110', 'en:e129', 'en:e133', 'en:e321', 'en:e322', 'en:e471'].sort(),
    );
  });

  it('reads E-numbers but not "vitamin E"', () => {
    expect(additivesInText('flour, E 460ii, E-330, vitamin E 400 IU')).toEqual(['en:e460ii', 'en:e330']);
  });

  it('avoids false matches found in real products', () => {
    // "of fatty acids" isn't a second additive; "acid carbonate" isn't "Carbonates"; cellulose gel is E460i.
    expect(additivesInText('emulsifier: mono and diglycerides of fatty acids, salt')).toEqual(['en:e471']);
    expect(additivesInText('raising agents (sodium acid carbonate)')).toEqual([]);
    expect(additivesInText('xanthan gum, cellulose gel').sort()).toEqual(['en:e415', 'en:e460i']);
  });

  it('ignores additive names that are also ordinary foods', () => {
    expect(additivesInText('whole grain amaranth, caramel pieces, gelatin, saffron')).toEqual([]);
  });
});

describe('productAdditives', () => {
  it('keeps only the most specific code (E460 + E460ii → E460ii)', () => {
    expect(productAdditives(SARGENTO_TAGS, SARGENTO_TEXT).sort()).toEqual(['en:e160b', 'en:e235', 'en:e460ii']);
    expect(productAdditives(['en:e150', 'en:e150d', 'en:e322'], '')).toEqual(['en:e150d', 'en:e322']);
  });
});

describe('Additives card', () => {
  it('explains powdered cellulose in plain words, once', () => {
    const s = analyzeAdditives(product({ingredientsText: SARGENTO_TEXT, additives: SARGENTO_TAGS}));
    const cellulose = s.findings.filter(f => /cellulose/i.test(f.title));
    expect(cellulose).toHaveLength(1);
    expect(cellulose[0].title).toBe('E460ii · Powdered cellulose');
    expect(cellulose[0].detail).toMatch(/^Plant fiber, usually purified from wood pulp\. In shredded and grated cheese it keeps the pieces from clumping/);
    expect(s.summary).toBe('3 additives explained');
  });

  it('finds additives for records without tags (label photo, Kroger)', () => {
    const s = analyzeAdditives(product({source: 'kroger', ingredientsText: SARGENTO_TEXT, additives: []}));
    const additives = s.findings.filter(f => f.id.startsWith('additive-en:'));
    expect(additives.map(f => f.title).sort()).toEqual(['E160b · Annatto', 'E235 · Natamycin', 'E460ii · Powdered cellulose']);
    expect(additives.find(f => f.title.startsWith('E460ii'))?.everyday).toMatch(/wood pulp, the same material paper is made from/);
  });
});
