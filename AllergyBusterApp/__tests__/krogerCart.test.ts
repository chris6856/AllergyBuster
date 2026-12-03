import {buildCartPlan, estimateTotal} from '../src/utils/krogerCart';
import {ShoppingListItem} from '../src/types/pantry';
import {StoreItemInfo} from '../src/services/krogerStores';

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

// Shapes from the live /kroger/prices (2026-12-02).
const CHEERIOS: StoreItemInfo = {upc: '0001600027526', description: 'General Mills Cheerios', size: '8.9 oz', price: {regular: 3.99, promo: 3.79}, stockLevel: 'HIGH', aisle: 'AISLE 4'};
const COKE: StoreItemInfo = {upc: '0004900000044', description: 'Coca-Cola Soda Bottle', size: '20 fl oz', price: {regular: 2.89, promo: null}, stockLevel: 'TEMPORARILY_OUT_OF_STOCK', aisle: null};
const INFO = {'0016000275263': CHEERIOS, '0049000000443': COKE};

describe('buildCartPlan', () => {
  it('sends unticked items found at the store, and lists the rest as not sent', () => {
    const plan = buildCartPlan(
      [
        item({label: 'Cheerios', gtin: '0016000275263', quantity: 2, approvalStatus: 'approved'}),
        item({label: 'Coke', gtin: '0049000000443'}),
        item({label: 'milk'}),
        item({label: 'Unknown thing', gtin: '0000000000017'}),
        item({label: 'Already bought', gtin: '0016000275263', checked: true}),
      ],
      INFO,
    );
    expect(plan.lines.map(l => [l.label, l.upc, l.quantity, l.price, l.selected, l.outOfStock])).toEqual([
      ['Cheerios', '0001600027526', 2, 3.79, true, false],
      ['Coke', '0004900000044', 1, 2.89, true, true],
    ]);
    expect(plan.notSent).toEqual(['milk', 'Unknown thing']);
  });

  it('starts items with warnings unticked (warnings first)', () => {
    const plan = buildCartPlan(
      [
        item({label: 'Recalled', gtin: '0016000275263', recall: {id: 'H-1', classification: 'Class I', status: 'Ongoing', reason: 'Listeria', reportDate: null}}),
        item({label: 'Avoid', gtin: '0049000000443', approvalStatus: 'avoid', recheckNeeded: true}),
      ],
      INFO,
    );
    expect(plan.lines.map(l => [l.label, l.selected, l.warnings])).toEqual([
      ['Recalled', false, ['FDA recall H-1: Listeria']],
      ['Avoid', false, ['You marked it "Avoid"', 'Ingredients changed since you reviewed it']],
    ]);
  });

  it('estimates the total of ticked lines', () => {
    const {lines} = buildCartPlan([item({label: 'Cheerios', gtin: '0016000275263', quantity: 2}), item({label: 'Coke', gtin: '0049000000443'})], INFO);
    expect(estimateTotal(lines)).toEqual({total: 10.47, unpriced: 0});
    expect(estimateTotal([{...lines[0], price: null}])).toEqual({total: 0, unpriced: 1});
  });
});
