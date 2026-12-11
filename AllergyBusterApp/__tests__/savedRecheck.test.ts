import {runMigrations} from '../src/storage/migrations';
import {setDbForTesting} from '../src/storage/db';
import {getSavedProduct, saveProduct, setDecision} from '../src/storage/pantryStore';
import {addItem, createList} from '../src/storage/listStore';
import {runWeeklyRecheck} from '../src/services/savedRecheck';
import {ProductRecord} from '../src/types/product';
import {nodeDb} from '../test-utils/nodeSqlite';

jest.mock('@op-engineering/op-sqlite', () => ({open: jest.fn()}));
jest.mock('../src/services/lookupService', () => ({lookupViaWorker: jest.fn()}));

function product(gtin: string, over: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: gtin,
    name: `Product ${gtin.slice(-3)}`,
    brand: 'Brand',
    allergens: {declared: [], traces: []},
    ingredientsText: 'oats, sugar, salt',
    source: 'openfoodfacts',
    gtin,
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
    fetchedAt: '2026-11-19T00:00:00.000Z',
    ...over,
  } as ProductRecord;
}

const A = '0000000000017'; // approved, formula changes
const B = '0000000000024'; // approved, unchanged
const P = '0000000000031'; // approved from a label photo only
const NOW = new Date('2026-12-01T12:00:00Z');

beforeEach(async () => {
  const db = nodeDb();
  await runMigrations(db);
  setDbForTesting(db);
  for (const g of [A, B]) {
    await saveProduct(product(g), 'lookup');
    await setDecision(g, 'approved');
  }
  await saveProduct(product(P, {ingredientsText: 'oats, sugar (from my photo)'}), 'photo');
  await setDecision(P, 'approved');
});
afterAll(() => setDbForTesting(null));

const database: Record<string, ProductRecord> = {
  [A]: product(A, {ingredientsText: 'oats, sugar, salt, almonds'}),
  [B]: product(B),
  [P]: product(P, {ingredientsText: 'OATS, SUGAR, natural flavor'}),
};

describe('weekly recheck of saved products', () => {
  it('flags only products whose database ingredients changed, and notifies', async () => {
    const notify = jest.fn().mockResolvedValue(true);
    const result = await runWeeklyRecheck(notify, NOW, async g => database[g] ?? null);

    expect(result?.checked).toBe(3);
    expect(result?.changed).toEqual([{gtin: A, name: 'Product 017'}]);
    expect(notify).toHaveBeenCalledWith([{gtin: A, name: 'Product 017'}]);

    expect((await getSavedProduct(A))?.recheckNeeded).toBe(true);
    expect((await getSavedProduct(A))?.approval?.status).toBe('approved'); // decision kept
    expect((await getSavedProduct(B))?.recheckNeeded).toBe(false);
    // A photographed product isn't flagged because the database text differs from the photo.
    expect((await getSavedProduct(P))?.recheckNeeded).toBe(false);
    expect((await getSavedProduct(P))?.latest.ingredientsText).toBe('oats, sugar (from my photo)');
  });

  it('runs at most once a week', async () => {
    const lookup = jest.fn(async (g: string) => database[g] ?? null);
    await runWeeklyRecheck(jest.fn(), NOW, lookup);
    lookup.mockClear();
    expect(await runWeeklyRecheck(jest.fn(), new Date('2026-12-07T12:00:00Z'), lookup)).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
    await runWeeklyRecheck(jest.fn(), new Date('2026-12-08T13:00:00Z'), lookup);
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it('checks list items first, and retries next time if the lookup service is down', async () => {
    const listId = await createList('Groceries');
    await addItem(listId, {gtin: B, label: 'B'});
    const seen: string[] = [];
    const failing = async (g: string) => {
      seen.push(g);
      throw new Error('offline');
    };
    await expect(runWeeklyRecheck(jest.fn(), NOW, failing)).rejects.toThrow('offline');
    expect(seen).toEqual([B]);
    // Not marked as run: the next launch tries again.
    const lookup = jest.fn(async (g: string) => database[g] ?? null);
    await runWeeklyRecheck(jest.fn(), NOW, lookup);
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it("doesn't notify when nothing changed, or for products saved without a decision", async () => {
    const notify = jest.fn();
    await saveProduct(product('0000000000048'), 'lookup'); // no decision
    const changedDb: Record<string, ProductRecord> = {...database, [A]: product(A), '0000000000048': product('0000000000048', {ingredientsText: 'new'})};
    const result = await runWeeklyRecheck(notify, NOW, async g => changedDb[g] ?? null);
    expect(result?.changed).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });
});
