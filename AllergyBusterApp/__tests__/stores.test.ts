import {httpClient} from '../src/services/http';
import {describeStoreInfo, fetchStoreInfo, storeAddress, storeDisplayName} from '../src/services/krogerStores';
import {runMigrations} from '../src/storage/migrations';
import {setDbForTesting} from '../src/storage/db';
import {addStore, listStores, removeStore} from '../src/storage/storeStore';
import {createList, duplicateList, getLists, setListStore} from '../src/storage/listStore';
import * as loyalty from '../src/storage/loyaltyStore';
import {nodeDb} from '../test-utils/nodeSqlite';

jest.mock('@op-engineering/op-sqlite', () => ({open: jest.fn()}));
jest.mock('../src/services/http', () => ({httpClient: {get: jest.fn()}}));
const mockGet = httpClient.get as jest.Mock;

// Shape from the live Worker /kroger/locations (2026-12-02).
const OTR = {
  locationId: '01400513',
  chain: 'KROGER',
  name: 'Kroger - Kroger On the Rhine',
  address: {line1: '100 E Court St', city: 'Cincinnati', state: 'OH', zip: '45202'},
};
const NEWPORT = {...OTR, locationId: '01400473', name: 'Kroger - Newport', address: {line1: '20 W 6th St', city: 'Newport', state: 'KY', zip: '41071'}};

describe('Kroger store helpers', () => {
  it('formats store names and addresses', () => {
    expect(storeDisplayName(OTR)).toBe('Kroger On the Rhine');
    expect(storeDisplayName(NEWPORT)).toBe('Kroger Newport');
    expect(storeDisplayName({...OTR, chain: 'RALPHS', name: 'Ralphs - Hollywood'})).toBe('Ralphs Hollywood');
    expect(storeAddress(OTR)).toBe('100 E Court St, Cincinnati, OH');
  });

  it('describes price, sale, aisle and stock', () => {
    expect(describeStoreInfo({description: '', size: null, price: {regular: 3.99, promo: null}, stockLevel: 'HIGH', aisle: 'AISLE 4'})).toEqual({
      text: '$3.99 · Aisle 4',
      onSale: false,
      out: false,
    });
    expect(describeStoreInfo({description: '', size: null, price: {regular: 3.99, promo: 3.79}, stockLevel: 'LOW', aisle: 'FRONT-OTHER'})).toEqual({
      text: '$3.79 sale (was $3.99) · Front-Other · Low stock',
      onSale: true,
      out: false,
    });
    expect(describeStoreInfo({description: '', size: null, price: null, stockLevel: 'TEMPORARILY_OUT_OF_STOCK', aisle: null}).out).toBe(true);
  });

  it('asks for store info in batches of 60 barcodes', async () => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({data: {items: {}}});
    const gtins = Array.from({length: 70}, (_, i) => String(1000000000000 + i));
    await fetchStoreInfo('01400513', [...gtins, gtins[0]]);
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet.mock.calls[0][1].params.gtins.split(',')).toHaveLength(60);
    expect(mockGet.mock.calls[1][1].params).toEqual({locationId: '01400513', gtins: gtins.slice(60).join(',')});
  });
});

describe('saved stores and list store/fulfilment', () => {
  beforeEach(async () => {
    const db = nodeDb();
    await runMigrations(db);
    setDbForTesting(db);
  });
  afterAll(() => setDbForTesting(null));

  it('saves stores once each and removes them', async () => {
    const id = await addStore({retailer: 'kroger', locationId: '01400513', name: 'Kroger On the Rhine', address: 'Cincinnati'});
    expect(await addStore({retailer: 'kroger', locationId: '01400513', name: 'Kroger OTR', address: 'Cincinnati'})).toBe(id);
    await addStore({retailer: 'kroger', locationId: '01400473', name: 'Kroger Newport', address: 'Newport'});
    expect((await listStores()).map(s => s.name)).toEqual(['Kroger OTR', 'Kroger Newport']);
  });

  it('sets a list store and fulfilment, copies it on duplicate, and clears it when the store is removed', async () => {
    const storeId = await addStore({retailer: 'kroger', locationId: '01400513', name: 'Kroger On the Rhine', address: ''});
    const list = await createList('Weekly');
    expect((await getLists())[0]).toMatchObject({storeId: null, fulfilment: 'in_store'});

    await setListStore(list, storeId, 'pickup');
    const copy = await duplicateList(list, 'Weekly copy');
    expect((await getLists()).map(l => [l.id === copy, l.storeId, l.fulfilment])).toEqual([
      [false, storeId, 'pickup'],
      [true, storeId, 'pickup'],
    ]);

    await removeStore(storeId);
    expect((await getLists()).map(l => [l.storeId, l.fulfilment])).toEqual([
      [null, 'pickup'],
      [null, 'pickup'],
    ]);
  });
});

describe('loyalty number', () => {
  beforeEach(async () => {
    const db = nodeDb();
    await runMigrations(db);
    setDbForTesting(db);
  });

  it('accepts a phone-number Alt ID or card number, digits only', () => {
    expect(loyalty.cleanLoyaltyNumber('(513) 555-0100')).toBe('5135550100');
    expect(loyalty.cleanLoyaltyNumber('4800 1234 5678')).toBe('480012345678');
    expect(loyalty.cleanLoyaltyNumber('12345')).toBeNull();
    expect(loyalty.formatLoyaltyNumber('5135550100')).toBe('513 555 0100');
    expect(loyalty.formatLoyaltyNumber('480012345678')).toBe('4800 1234 5678');
  });

  it('saves and removes it on the device', async () => {
    await loyalty.setLoyaltyNumber('kroger', '5135550100');
    expect(await loyalty.getLoyaltyNumbers()).toEqual({kroger: '5135550100'});
    await loyalty.setLoyaltyNumber('kroger', null);
    expect(await loyalty.getLoyaltyNumbers()).toEqual({});
  });
});
