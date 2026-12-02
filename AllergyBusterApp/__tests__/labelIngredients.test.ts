import {extractIngredientList, mergeLabelIntoRecord} from '../src/utils/labelIngredients';
import {runMigrations} from '../src/storage/migrations';
import {setDbForTesting} from '../src/storage/db';
import {getSavedProduct, saveProduct} from '../src/storage/pantryStore';
import {ProductRecord} from '../src/types/product';
import {nodeDb} from '../test-utils/nodeSqlite';

jest.mock('@op-engineering/op-sqlite', () => ({open: jest.fn()}));

const HAND_SOAP_LABEL = `Mrs. Meyer's CLEAN DAY
Peppermint Hand Soap
INGREDIENTS: Water, Sodium Laureth Sulfate, Cocamidopropyl Betaine,
Glycerin, Fragrance, Aloe Barbadensis Leaf Juice, Limonene, Linalool.
WARNING: For external use only. Avoid contact with eyes.
Distributed by Mrs. Meyer's Clean Day, Racine WI`;

const DRUG_FACTS = `Drug Facts
Active ingredients (in each 10 mL) Purpose
Dextromethorphan HBr 20 mg ... Cough suppressant
Guaifenesin 400 mg ... Expectorant
Uses temporarily relieves cough
Warnings Do not use if you are now taking a prescription monoamine oxidase inhibitor (MAOI)
Inactive ingredients anhydrous citric acid, FD&C red no. 40, glycerin, menthol, sodium benzoate, water
Questions? 1-800-762-4672`;

const FOOD = `Nutrition Facts Serving size 1 bar
Ingredients: rolled oats, honey, almonds, peanut butter (peanuts, salt).
Contains: peanuts, tree nuts (almonds). May contain milk.
Made in a facility that also processes soy.`;

describe('extractIngredientList', () => {
  it('reads a household / cosmetic ingredient list and stops at the warning', () => {
    expect(extractIngredientList(HAND_SOAP_LABEL)).toBe(
      'Water, Sodium Laureth Sulfate, Cocamidopropyl Betaine, Glycerin, Fragrance, Aloe Barbadensis Leaf Juice, Limonene, Linalool',
    );
  });

  it('reads Drug Facts active and inactive ingredients', () => {
    const list = extractIngredientList(DRUG_FACTS);
    expect(list).toMatch(/^Dextromethorphan HBr 20 mg/);
    expect(list).toMatch(/Guaifenesin 400 mg/);
    expect(list).toMatch(/anhydrous citric acid, FD&C red no\. 40, glycerin, menthol, sodium benzoate, water$/);
    expect(list).not.toMatch(/Questions/);
  });

  it('reads a food list and stops at "Contains:"', () => {
    expect(extractIngredientList(FOOD)).toBe('rolled oats, honey, almonds, peanut butter (peanuts, salt)');
  });

  it('returns nothing rather than guessing when there is no ingredient list', () => {
    expect(extractIngredientList('Peppermint Hand Soap\n12.5 fl oz')).toBe('');
  });
});

function recognised(over: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: 'k1',
    name: "Mrs. Meyer's Clean Day Peppermint Hand Soap",
    brand: "Mrs. Meyer's Clean Day",
    allergens: {declared: [], traces: []},
    ingredientsText: '',
    source: 'kroger',
    gtin: '0808124702066',
    category: 'personal_care',
    categoryTags: [],
    additives: [],
    labels: [],
    ingredientsAnalysis: [],
    novaGroup: null,
    packaging: [],
    nutrition: null,
    completeness: {hasIngredients: false, hasAllergenTags: false, hasNutrition: false, hasPackaging: false, sourceScore: null},
    sourceUpdatedAt: null,
    fetchedAt: '2026-12-01T00:00:00.000Z',
    ...over,
  };
}

describe('mergeLabelIntoRecord', () => {
  it('fills in ingredients, allergens and label text from the photo', () => {
    const m = mergeLabelIntoRecord(recognised({category: 'food', gtin: '0000000000002'}), FOOD);
    expect(m.ingredientsSource).toBe('label_photo');
    expect(m.completeness.hasIngredients).toBe(true);
    expect(m.allergens.declared).toEqual(expect.arrayContaining(['Peanuts', 'Tree Nuts']));
    expect(m.allergens.traces).toEqual(expect.arrayContaining(['Milk', 'Soy']));
    expect(m.labelText).toContain('Made in a facility');
  });

  it('keeps the product unmarked when the photo had no ingredient list', () => {
    const m = mergeLabelIntoRecord(recognised(), 'Peppermint Hand Soap 12.5 fl oz');
    expect(m.ingredientsSource).toBeUndefined();
    expect(m.completeness.hasIngredients).toBe(false);
  });
});

describe('saved label data is not overwritten by an empty lookup', () => {
  beforeEach(async () => {
    const db = nodeDb();
    await runMigrations(db);
    setDbForTesting(db);
  });
  afterAll(() => setDbForTesting(null));

  it('keeps the label-photo ingredients when a later lookup has none', async () => {
    await saveProduct(mergeLabelIntoRecord(recognised(), HAND_SOAP_LABEL), 'photo');
    const r = await saveProduct(recognised({name: 'Renamed in catalog'}), 'lookup');
    expect(r.changed).toBe(false);
    const saved = await getSavedProduct('0808124702066');
    expect(saved?.latest.ingredientsSource).toBe('label_photo');
    expect(saved?.latest.ingredientsText).toMatch(/Sodium Laureth Sulfate/);
    expect(saved?.name).toBe('Renamed in catalog'); // metadata still refreshes
  });

  it('does replace label data when the database gains a real ingredient list', async () => {
    await saveProduct(mergeLabelIntoRecord(recognised(), HAND_SOAP_LABEL), 'photo');
    const withData = recognised({
      source: 'openbeautyfacts',
      ingredientsText: 'Aqua, Sodium Laureth Sulfate, Parfum',
      completeness: {...recognised().completeness, hasIngredients: true},
    });
    expect((await saveProduct(withData)).changed).toBe(true);
    expect((await getSavedProduct('0808124702066'))?.latest.source).toBe('openbeautyfacts');
  });
});
