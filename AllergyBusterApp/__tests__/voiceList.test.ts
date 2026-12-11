import {matchItems, parseSpokenList} from '../src/utils/voiceList';

describe('parseSpokenList', () => {
  it('parses the plan example', () => {
    expect(parseSpokenList('Add milk, a dozen eggs and two boxes of Cheerios')).toEqual([
      {label: 'milk', quantity: 1},
      {label: 'eggs (dozen)', quantity: 1},
      {label: 'Cheerios', quantity: 2},
    ]);
  });

  it('handles numbers, measures, fillers and "to my list"', () => {
    expect(parseSpokenList('okay can you add 3 apples, a gallon of milk, a couple of avocados to my shopping list')).toEqual([
      {label: 'apples', quantity: 3},
      {label: 'milk (gallon)', quantity: 1},
      {label: 'avocados', quantity: 2},
    ]);
    expect(parseSpokenList('two pounds of ground beef plus bread then coffee.')).toEqual([
      {label: 'ground beef (lb)', quantity: 2},
      {label: 'bread', quantity: 1},
      {label: 'coffee', quantity: 1},
    ]);
  });

  it('keeps known "and" names whole', () => {
    expect(parseSpokenList('mac and cheese and bananas').map(i => i.label)).toEqual(['mac and cheese', 'bananas']);
    expect(parseSpokenList('Ben and Jerrys and milk', ['Ben and Jerrys']).map(i => i.label)).toEqual(['Ben and Jerrys', 'milk']);
  });

  it('ignores empty parts', () => {
    expect(parseSpokenList('add , and ')).toEqual([]);
    expect(parseSpokenList('')).toEqual([]);
  });
});

describe('matchItems', () => {
  const products = [
    {gtin: '0016000275263', label: 'General Mills Cheerios'},
    {gtin: '0016000275270', label: 'General Mills Honey Nut Cheerios'},
    {gtin: '0070470003016', label: 'Organic Valley Whole Milk'},
    {gtin: '0000000000017', label: 'Eggland\'s Best Large Eggs'},
  ];

  it('matches when exactly one approved product contains all the words', () => {
    const r = matchItems(parseSpokenList('milk, a dozen eggs, honey nut cheerios'), products);
    expect(r.map(x => x.match?.gtin ?? null)).toEqual(['0070470003016', '0000000000017', '0016000275270']);
  });

  it('leaves ambiguous or unknown items as free text', () => {
    const r = matchItems(parseSpokenList('cheerios and bananas'), products);
    expect(r.map(x => x.match)).toEqual([null, null]); // two Cheerios products
  });
});
