import {httpClient} from '../src/services/http';
import {checkDigit, extractGtins, ndcToGtin13, parseEnforcement} from '../src/utils/recallParse';
import {syncRecalls} from '../src/services/recallSync';
import {runMigrations} from '../src/storage/migrations';
import {setDbForTesting} from '../src/storage/db';
import {addItem, createList, getItems} from '../src/storage/listStore';
import {getSyncMeta, listRecallMatches, recallsForGtin} from '../src/storage/recallStore';
import {assessForList} from '../src/utils/listScanCheck';
import {nodeDb} from '../test-utils/nodeSqlite';

jest.mock('@op-engineering/op-sqlite', () => ({open: jest.fn()}));
jest.mock('../src/services/http', () => ({httpClient: {get: jest.fn()}}));
const mockGet = httpClient.get as jest.Mock;

// Real openFDA enforcement records (fetched 2026-12-01).
const SALMON = {
  recall_number: 'H-0192-2027',
  product_description: 'Starfish Seafood Cold Smoked Norwegian Salmon',
  code_info: 'UPC Code: 4751048940099 Product Code: Best before: 27.11.2027 LOT: D080-148',
  recalling_firm: 'Krasnyi Oktyabr Inc',
  reason_for_recall: 'Contaminated with Listeria monocytogenes',
  classification: 'Class I',
  status: 'Ongoing',
  report_date: '20261111',
};
const TRIO = {
  ...SALMON,
  recall_number: 'H-0191-2027',
  product_description: 'Starfish Seafood Cold Smoked Trio Salmon Halibut Trout',
  code_info: 'Lot Number: D139149161-153 Expiration Date: 12/01/2027 UPC: 4751048940341',
};
const CINNAMON = {
  recall_number: 'H-0202-2027',
  product_description: 'Wise Wife ground cinnamon in plastic container with black screw top cap, 3.88 oz',
  code_info: 'Best Before: 4/25/2027 UPC: 0688474302754',
  recalling_firm: 'SLR Food Distribution, Inc.',
  reason_for_recall: 'Product contains elevated levels of lead',
  classification: 'Class II',
  status: 'Ongoing',
  report_date: '20261111',
};
const TOOTHPASTE = {
  recall_number: 'D-0176-2027',
  product_description: 'ORL Organic Oral Care Cinnamint toothpaste, 4 oz., ORL, ORL Labs, LLC, Scottsdale, Arizona, USA UPC# 850006245512',
  code_info: 'Lots 241209P3, 250129P3, 250508P3, 25112P3 & 260511P3, any Expiration Date between 9/26 and 8/28.',
  recalling_firm: 'ORL Labs LLC',
  reason_for_recall: 'Cross-contamination: progesterone, estradiol, or DHEA found',
  classification: 'Class II',
  status: 'Ongoing',
  report_date: '20261118',
};
const COMPOUNDED = {
  recall_number: 'D-0145-2027',
  product_description: 'THYMOSIN ALPHA-1 (MDV) 3MG/ML **5ML**, VMC, Victory Medical Center Pharmacy, Austin, Texas',
  code_info: 'Lot, expiry:  Lot  2033588 , exp 11/3/2026;  Lot  2044847 , exp 11/13/2026',
  recalling_firm: 'Victory Medical Center Pharmacy',
  reason_for_recall: 'Lack of Processing Controls',
  classification: 'Class II',
  status: 'Ongoing',
  report_date: '20261111',
};

describe('barcode extraction', () => {
  it('computes GS1 check digits', () => {
    expect(checkDigit('03600029145')).toBe('2'); // UPC-A 036000291452
    expect(checkDigit('400638133393')).toBe('1'); // EAN-13 4006381333931
  });

  it('reads labelled UPC/EAN codes from real recalls', () => {
    expect(extractGtins(SALMON.code_info)).toEqual(['4751048940099']);
    expect(extractGtins(CINNAMON.code_info)).toEqual(['0688474302754']);
    expect(extractGtins(TOOTHPASTE.product_description)).toEqual(['0850006245512']);
  });

  it('never reads lot numbers as barcodes', () => {
    expect(extractGtins(TRIO.code_info)).toEqual(['4751048940341']);
    expect(extractGtins(COMPOUNDED.code_info)).toEqual([]);
    // A valid-check-digit number with no UPC label is ignored.
    expect(extractGtins('Lot 036000291452 exp 2027')).toEqual([]);
  });

  it('rejects a labelled number with a wrong check digit', () => {
    expect(extractGtins('UPC: 036000291453')).toEqual([]);
  });

  it('reads spaced and listed UPCs, and UPCs printed without a check digit', () => {
    expect(extractGtins('UPC 0 36000 29145 2, 0 12000 00130 9')).toEqual(['0036000291452']);
    expect(extractGtins('UPC 03600029145')).toEqual(['0036000291452']);
  });

  it('turns NDC codes into the drug barcode', () => {
    expect(ndcToGtin13('0031-8760-12')).toBe('0300318760123'); // '3' + NDC + check digit
    expect(extractGtins('Robitussin DM, NDC 0031-8760-12, 4 fl oz')).toEqual(['0300318760123']);
  });

  it('parses an enforcement record, and skips ones with no barcode', () => {
    expect(parseEnforcement(SALMON, 'fda_food')).toMatchObject({
      id: 'H-0192-2027',
      gtins: ['4751048940099'],
      classification: 'Class I',
      status: 'Ongoing',
      reportDate: '2026-11-11',
    });
    expect(parseEnforcement(COMPOUNDED, 'fda_drug')).toBeNull();
  });
});

describe('recall sync and list matching', () => {
  let listId = '';
  beforeEach(async () => {
    const db = nodeDb();
    await runMigrations(db);
    setDbForTesting(db);
    // Lists hold gtins; the products don't need to be saved.
    await db.execute('PRAGMA foreign_keys = OFF');
    listId = await createList('Groceries');
    await addItem(listId, {gtin: '0688474302754', label: 'Wise Wife cinnamon'});
    await addItem(listId, {gtin: '0016000275263', label: 'Cheerios'});
    await addItem(listId, {label: 'milk'});
    mockGet.mockReset();
    mockGet.mockImplementation((url: string) =>
      url.includes('/food/')
        ? Promise.resolve({data: {meta: {results: {total: 3}}, results: [SALMON, CINNAMON, TRIO]}})
        : Promise.reject({response: {status: 404}}),
    );
  });
  afterAll(() => setDbForTesting(null));

  const NOW = new Date('2026-12-01T12:00:00Z');

  it('downloads recalls, matches only list items, and notifies once', async () => {
    const notify = jest.fn().mockResolvedValue(true);
    const fresh = await syncRecalls(notify, NOW);
    expect(fresh.map(m => [m.recall.id, m.label, m.listName])).toEqual([['H-0202-2027', 'Wise Wife cinnamon', 'Groceries']]);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(mockGet.mock.calls[0][1].params.search).toBe('report_date:[20251201 TO 20261201]');

    expect(await listRecallMatches(true)).toEqual([]); // already notified
    expect(await getSyncMeta()).toEqual({lastSyncAt: NOW.toISOString(), throughDate: '20261201'});

    // Within a day: no download.
    mockGet.mockClear();
    await syncRecalls(notify, new Date('2026-12-01T20:00:00Z'));
    expect(mockGet).not.toHaveBeenCalled();

    // Next day: incremental from the last date, with a 7-day overlap.
    await syncRecalls(notify, new Date('2026-12-02T13:00:00Z'));
    expect(mockGet.mock.calls[0][1].params.search).toBe('report_date:[20261124 TO 20261202]');
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('retries the notification later if notifications are off', async () => {
    await syncRecalls(jest.fn().mockResolvedValue(false), NOW);
    expect(await listRecallMatches(true)).toHaveLength(1);
  });

  it('shows the recall on the list item', async () => {
    await syncRecalls(jest.fn().mockResolvedValue(true), NOW);
    const items = await getItems(listId);
    expect(items.find(i => i.label === 'Wise Wife cinnamon')?.recall).toEqual({
      id: 'H-0202-2027',
      classification: 'Class II',
      status: 'Ongoing',
      reason: 'Product contains elevated levels of lead',
      reportDate: '2026-11-11',
    });
    expect(items.filter(i => i.recall)).toHaveLength(1);
  });

  it('warns before adding a recalled product by scan', async () => {
    await syncRecalls(jest.fn().mockResolvedValue(true), NOW);
    const record: any = {
      gtin: '4751048940099',
      allergens: {declared: [], traces: []},
      ingredients: [],
      completeness: {hasIngredients: true, hasAllergenTags: true},
      category: 'food',
    };
    const a = assessForList(record, [], null, {recalls: await recallsForGtin('4751048940099')});
    expect(a.verdict).toBe('warn');
    expect(a.reasons[0]).toBe('FDA recall (Class I, Ongoing): Contaminated with Listeria monocytogenes');
  });
});
