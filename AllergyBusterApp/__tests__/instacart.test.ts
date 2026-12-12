import {buildInstacartLines} from '../src/utils/instacartList';
import {buildProductsLinkBody, parseListRequest, toInstacartUpc} from '../../worker/src/instacart';
import {ShoppingListItem} from '../src/types/pantry';

const item = (over: Partial<ShoppingListItem>): ShoppingListItem => ({
  id: over.label ?? 'i',
  listId: 'l',
  gtin: null,
  label: 'Item',
  quantity: 1,
  checked: false,
  approvalStatus: null,
  recheckNeeded: false,
  category: null,
  recall: null,
  ...over,
});

describe('buildInstacartLines', () => {
  it('sends free text and products, skips ticked items, unticks warnings', () => {
    const lines = buildInstacartLines([
      item({label: 'bananas', quantity: 3}),
      item({label: 'Cheerios', gtin: '0016000275263', approvalStatus: 'approved'}),
      item({label: 'Old cereal', gtin: '0016000275264', approvalStatus: 'avoid'}),
      item({label: 'Already got', checked: true}),
    ]);
    expect(lines.map(l => [l.label, l.upc, l.quantity, l.selected])).toEqual([
      ['bananas', null, 3, true],
      ['Cheerios', '0016000275263', 1, true],
      ['Old cereal', '0016000275264', 1, false],
    ]);
    expect(lines[2].warnings).toEqual(['You marked it "Avoid"']);
  });
});

describe('worker: Instacart request', () => {
  it('converts barcodes to 12 or 14 digits', () => {
    expect(toInstacartUpc('0016000275263')).toBe('016000275263');
    expect(toInstacartUpc('5000159484695')).toBe('05000159484695');
    expect(toInstacartUpc('016000275263')).toBe('016000275263');
    expect(toInstacartUpc('12345678')).toBeNull();
    expect(toInstacartUpc('abc')).toBeNull();
  });

  it('validates items, clamps quantities and drops duplicate UPCs', () => {
    const r = parseListRequest({
      title: '  Weekly  ',
      items: [
        {name: 'Cheerios', quantity: 2, upc: '0016000275263'},
        {name: 'Cheerios again', quantity: 500, upc: '0016000275263'},
        {name: '  ', quantity: 1},
        {name: 'milk'},
        'junk',
      ],
    });
    expect(r).toEqual({
      title: 'Weekly',
      items: [
        {name: 'Cheerios', quantity: 2, upc: '016000275263'},
        {name: 'Cheerios again', quantity: 99, upc: null},
        {name: 'milk', quantity: 1, upc: null},
      ],
    });
    expect(parseListRequest({items: []})).toBeNull();
    expect(parseListRequest(null)).toBeNull();
  });

  it('builds the products_link body', () => {
    const body = buildProductsLinkBody('Weekly', [
      {name: 'Cheerios', quantity: 2, upc: '016000275263'},
      {name: 'milk', quantity: 1, upc: null},
    ]);
    expect(body.link_type).toBe('shopping_list');
    expect(body.line_items).toEqual([
      {name: 'Cheerios', display_text: 'Cheerios', line_item_measurements: [{quantity: 2, unit: 'each'}], upcs: ['016000275263']},
      {name: 'milk', display_text: 'milk', line_item_measurements: [{quantity: 1, unit: 'each'}]},
    ]);
  });
});
