import {restockSuggestions, snoozeRecord, SnoozeRecord} from '../src/utils/advisor';
import {runMigrations} from '../src/storage/migrations';
import {setDbForTesting} from '../src/storage/db';
import {addItem, createList, finishTrip, getPurchaseHistory, openItemKeys, purchaseItemKey, setChecked} from '../src/storage/listStore';
import {getAdvisorSettings, getSnoozes, setAdvisorSettings, setSnooze} from '../src/storage/advisorStore';
import {nodeDb} from '../test-utils/nodeSqlite';

jest.mock('@op-engineering/op-sqlite', () => ({open: jest.fn()}));

const buy = (label: string, date: string, gtin: string | null = null) => ({
  itemKey: purchaseItemKey(gtin, label),
  gtin,
  label,
  purchasedAt: `${date}T15:00:00.000Z`,
});
const NOW = new Date('2026-12-01T15:00:00Z');

// Milk every 6 days, last bought 7 days ago → due.
const MILK = ['2026-11-06', '2026-11-12', '2026-11-18', '2026-11-24'].map(d => buy('Milk', d));
// Cheerios every 14 days, last bought 5 days ago → not due.
const CHEERIOS = ['2026-10-29', '2026-11-12', '2026-11-26'].map(d => buy('Cheerios', d, '0016000275263'));

describe('restockSuggestions', () => {
  it('suggests items that are due by their own buying rhythm', () => {
    const s = restockSuggestions([...MILK, ...CHEERIOS], new Set(), {}, NOW);
    expect(s).toEqual([
      {
        itemKey: 'label:milk',
        gtin: null,
        label: 'Milk',
        turnDays: 6,
        daysSinceLast: 7,
        lastBought: '2026-11-24T15:00:00.000Z',
        reason: 'You usually buy it every 6 days; last bought 7 days ago.',
      },
    ]);
  });

  it('needs at least two shopping days, and ignores items already on a list', () => {
    expect(restockSuggestions([buy('Milk', '2026-11-01'), buy('Milk', '2026-11-01')], new Set(), {}, NOW)).toEqual([]);
    expect(restockSuggestions(MILK, new Set(['label:milk']), {}, NOW)).toEqual([]);
  });

  it('drops items not bought for a long time', () => {
    expect(restockSuggestions(MILK, new Set(), {}, new Date('2026-12-30T15:00:00Z'))).toEqual([]);
  });

  it('formats weekly turns', () => {
    const weekly = ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24'].map(d => buy('Eggs', d));
    expect(restockSuggestions(weekly, new Set(), {}, NOW)[0].reason).toBe('You usually buy it every week; last bought 7 days ago.');
  });

  it('"Not now" snoozes, then waits longer for that item until it is bought again', () => {
    const [milk] = restockSuggestions(MILK, new Set(), {}, NOW);
    const sn: SnoozeRecord = snoozeRecord(undefined, milk, NOW);
    expect(sn).toEqual({until: '2026-12-04T15:00:00.000Z', dismissals: 1, at: NOW.toISOString()});
    expect(restockSuggestions(MILK, new Set(), {'label:milk': sn}, new Date('2026-12-02T15:00:00Z'))).toEqual([]);

    // After the snooze, its turn is stretched by 25% (6 → 8 days; 11 days since: still due).
    const later = restockSuggestions(MILK, new Set(), {'label:milk': sn}, new Date('2026-12-05T15:00:00Z'));
    expect(later[0].turnDays).toBe(8);

    // Buying it again resets the patience.
    const bought = [...MILK, buy('Milk', '2026-12-06')];
    expect(restockSuggestions(bought, new Set(), {'label:milk': sn}, new Date('2026-12-12T15:00:00Z'))[0].turnDays).toBe(6);
    expect(snoozeRecord(sn, restockSuggestions(bought, new Set(), {}, new Date('2026-12-12T15:00:00Z'))[0], NOW).dismissals).toBe(1);
  });
});

describe('advisor storage', () => {
  beforeEach(async () => {
    const db = nodeDb();
    await runMigrations(db);
    setDbForTesting(db);
  });
  afterAll(() => setDbForTesting(null));

  it('stores the advisor name and settings', async () => {
    expect(await getAdvisorSettings()).toEqual({name: 'Shopping Advisor', enabled: true});
    await setAdvisorSettings({name: '  Penny  ', enabled: true});
    expect((await getAdvisorSettings()).name).toBe('Penny');
    await setAdvisorSettings({name: '', enabled: false});
    expect(await getAdvisorSettings()).toEqual({name: 'Shopping Advisor', enabled: false});
  });

  it('stores snoozes and knows what is already on a list', async () => {
    await setSnooze('label:milk', {until: 'u', dismissals: 2, at: 'a'});
    expect(await getSnoozes()).toEqual({'label:milk': {until: 'u', dismissals: 2, at: 'a'}});

    const list = await createList('Weekly');
    const milk = await addItem(list, {label: ' Milk '});
    expect(await openItemKeys()).toEqual(new Set(['label:milk']));
    await setChecked(milk, true);
    await finishTrip(list, 'remove');
    expect(await openItemKeys()).toEqual(new Set());
    expect((await getPurchaseHistory()).map(e => e.itemKey)).toEqual(['label:milk']);
  });
});
