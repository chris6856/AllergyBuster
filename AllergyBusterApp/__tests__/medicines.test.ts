import {httpClient} from '../src/services/http';
import {parseEpcClasses, parseRelatedIngredients, resolveMedicine, searchMedicines} from '../src/services/rxnav';
import {runMigrations} from '../src/storage/migrations';
import {setDbForTesting} from '../src/storage/db';
import {addMedicine, listMedicines, removeMedicine} from '../src/storage/medicineStore';
import {nodeDb} from '../test-utils/nodeSqlite';

jest.mock('@op-engineering/op-sqlite', () => ({open: jest.fn()}));
jest.mock('../src/services/http', () => ({httpClient: {get: jest.fn()}}));

const mockGet = httpClient.get as jest.Mock;

// Shapes captured from the live RxNav API (2026-12-02).
const RX = {
  '/rxcui.json?name=zoloft': {idGroup: {rxnormId: ['82728']}},
  '/rxcui.json?name=sotalol': {idGroup: {rxnormId: ['9947']}},
  '/rxcui.json?name=solotal': {idGroup: {}},
  '/rxcui.json?name=sotolol': {idGroup: {}},
  '/rxcui.json?name=solketal': {idGroup: {rxnormId: ['2180790']}},
  '/spellingsuggestions.json?name=solotal': {suggestionGroup: {suggestionList: {suggestion: ['solketal']}}},
  '/spellingsuggestions.json?name=sotolol': {suggestionGroup: {suggestionList: {suggestion: ['sotalol']}}},
  '/spellingsuggestions.json?name=zoloft': {suggestionGroup: {suggestionList: {suggestion: ['zoloft']}}},
  '/rxcui/82728/properties.json': {properties: {rxcui: '82728', name: 'Zoloft', tty: 'BN'}},
  '/rxcui/82728/related.json?tty=IN MIN': {relatedGroup: {conceptGroup: [{tty: 'IN', conceptProperties: [{rxcui: '36437', name: 'sertraline'}]}]}},
  '/rxclass/class/byRxcui.json?rxcui=36437': {rxclassDrugInfoList: {rxclassDrugInfo: [{rxclassMinConceptItem: {className: 'Serotonin Reuptake Inhibitor'}}]}},
  // Eliquis (brand) → apixaban, a Factor Xa inhibitor (live RxNav, 2026-12-05).
  '/rxcui.json?name=eliquis': {idGroup: {rxnormId: ['1364436']}},
  '/spellingsuggestions.json?name=eliquis': {suggestionGroup: {suggestionList: {suggestion: ['eliquis']}}},
  '/rxcui/1364436/properties.json': {properties: {rxcui: '1364436', name: 'Eliquis', tty: 'BN'}},
  '/rxcui/1364436/related.json?tty=IN MIN': {relatedGroup: {conceptGroup: [{tty: 'IN', conceptProperties: [{rxcui: '1364430', name: 'apixaban'}]}, {tty: 'MIN'}]}},
  '/rxclass/class/byRxcui.json?rxcui=1364430': {rxclassDrugInfoList: {rxclassDrugInfo: [{rxclassMinConceptItem: {className: 'Factor Xa Inhibitor'}}]}},
  '/rxcui/9947/properties.json': {properties: {rxcui: '9947', name: 'sotalol', tty: 'IN'}},
  '/rxclass/class/byRxcui.json?rxcui=9947': {rxclassDrugInfoList: {rxclassDrugInfo: [{rxclassMinConceptItem: {className: 'Antiarrhythmic'}}]}},
} as Record<string, unknown>;

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockImplementation((url: string, cfg?: {params?: Record<string, string>}) => {
    const path = url.replace('https://rxnav.nlm.nih.gov/REST', '');
    const p = cfg?.params ?? {};
    const key =
      path === '/rxcui.json' || path === '/spellingsuggestions.json' ? `${path}?name=${p.name}`
      : path.endsWith('/related.json') ? `${path}?tty=${p.tty}`
      : path === '/rxclass/class/byRxcui.json' ? `${path}?rxcui=${p.rxcui}`
      : path;
    return key in RX ? Promise.resolve({data: RX[key]}) : Promise.reject(new Error(`unmocked ${key}`));
  });
});

describe('RxNav parsing', () => {
  it('parses related ingredients and EPC classes', () => {
    expect(parseRelatedIngredients(RX['/rxcui/82728/related.json?tty=IN MIN'])).toEqual([{rxcui: '36437', name: 'sertraline'}]);
    expect(parseEpcClasses(RX['/rxclass/class/byRxcui.json?rxcui=36437'])).toEqual(['Serotonin Reuptake Inhibitor']);
    expect(parseEpcClasses({})).toEqual([]);
  });
});

describe('searchMedicines', () => {
  it('returns the exact match first', async () => {
    expect(await searchMedicines('zoloft')).toEqual([{rxcui: '82728', name: 'zoloft', match: 'exact'}]);
  });

  it('offers spelling suggestions for misspellings', async () => {
    expect(await searchMedicines('sotolol')).toEqual([{rxcui: '9947', name: 'sotalol', match: 'suggested'}]);
  });

  it('only offers (never picks) a suggestion, which may not be a medicine', async () => {
    // RxNav suggests "solketal" (a solvent) for "solotal": shown as a
    // suggestion for the user to reject; the screen also offers "save as typed".
    expect(await searchMedicines('solotal')).toEqual([{rxcui: '2180790', name: 'solketal', match: 'suggested'}]);
  });

  it('ignores very short input', async () => {
    expect(await searchMedicines('a')).toEqual([]);
    expect(mockGet).not.toHaveBeenCalled();
  });
});

describe('resolveMedicine', () => {
  it('resolves a brand name to its ingredient and drug class', async () => {
    expect(await resolveMedicine('82728')).toEqual({
      name: 'Zoloft',
      ingredients: ['sertraline'],
      classes: ['Serotonin Reuptake Inhibitor'],
    });
  });

  it('resolves Eliquis to apixaban, a blood thinner', async () => {
    expect(await searchMedicines('eliquis')).toEqual([{rxcui: '1364436', name: 'eliquis', match: 'exact'}]);
    expect(await resolveMedicine('1364436')).toEqual({name: 'Eliquis', ingredients: ['apixaban'], classes: ['Factor Xa Inhibitor']});
  });

  it('sends tty so RxNav reads two types (IN+MIN), not a literal plus (IN%2BMIN)', () => {
    // RxNav rejects %2B with "Path or Query Parameter error"; that broke every brand name.
    const realAxios = jest.requireActual('axios');
    const uri = realAxios.getUri({url: 'https://rxnav.nlm.nih.gov/REST/rxcui/1/related.json', params: {tty: 'IN MIN'}});
    expect(uri).toBe('https://rxnav.nlm.nih.gov/REST/rxcui/1/related.json?tty=IN+MIN');
  });

  it('uses an ingredient concept directly', async () => {
    expect(await resolveMedicine('9947')).toEqual({name: 'sotalol', ingredients: ['sotalol'], classes: ['Antiarrhythmic']});
  });
});

describe('medicineStore', () => {
  beforeEach(async () => {
    const db = nodeDb();
    await runMigrations(db);
    setDbForTesting(db);
  });
  afterAll(() => setDbForTesting(null));

  it('adds, lists, de-duplicates and removes medicines', async () => {
    const id = await addMedicine({enteredName: 'Zoloft', displayName: 'Zoloft', rxcui: '82728', ingredients: ['Sertraline'], classes: ['Serotonin Reuptake Inhibitor']});
    const again = await addMedicine({enteredName: 'zoloft', displayName: 'Zoloft', rxcui: '82728', ingredients: [], classes: []});
    expect(again).toBe(id);
    await addMedicine({enteredName: 'solotal', displayName: 'solotal', rxcui: null, ingredients: [], classes: []});

    const meds = await listMedicines();
    expect(meds.map(m => [m.displayName, m.rxcui, m.ingredients])).toEqual([
      ['solotal', null, []],
      ['Zoloft', '82728', ['sertraline']],
    ]);
    await removeMedicine(id);
    expect((await listMedicines()).map(m => m.displayName)).toEqual(['solotal']);
  });
});
