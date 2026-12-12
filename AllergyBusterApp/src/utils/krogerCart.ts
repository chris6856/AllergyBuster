import {ShoppingListItem} from '../types/pantry';
import {StoreItemInfo} from '../services/krogerStores';

/**
 * Which list items can go to the Kroger cart (2.0, plan 2.5). Warnings
 * first: anything the user would be warned about on the list (FDA recall,
 * "Avoid", "Needs review", ingredients changed) starts unticked, so it is
 * only sent if the user chooses it.
 */
export interface CartLine {
  itemId: string;
  label: string;
  /** Kroger's 13-digit product ID. */
  upc: string;
  quantity: number;
  /** Shown price (sale price if on sale). */
  price: number | null;
  warnings: string[];
  /** Ticked by default (no warnings). */
  selected: boolean;
  outOfStock: boolean;
}

export interface CartPlan {
  lines: CartLine[];
  /** Unticked list items Kroger can't take: free text or not found at this store. */
  notSent: string[];
}

/** What the user would be warned about on the list; shared with Instacart. */
export function itemWarnings(it: ShoppingListItem): string[] {
  const warnings: string[] = [];
  if (it.recall) {
    warnings.push(`FDA recall ${it.recall.id}: ${it.recall.reason}`);
  }
  if (it.approvalStatus === 'avoid') {
    warnings.push('You marked it "Avoid"');
  } else if (it.approvalStatus === 'needs_review') {
    warnings.push('You marked it "Needs review"');
  }
  if (it.recheckNeeded) {
    warnings.push('Ingredients changed since you reviewed it');
  }
  return warnings;
}

export function buildCartPlan(items: ShoppingListItem[], info: Record<string, StoreItemInfo>): CartPlan {
  const lines: CartLine[] = [];
  const notSent: string[] = [];
  for (const it of items.filter(i => !i.checked)) {
    const k = it.gtin ? info[it.gtin] : undefined;
    if (!k?.upc || !/^\d{13}$/.test(k.upc)) {
      notSent.push(it.label);
      continue;
    }
    const warnings = itemWarnings(it);
    const p = k.price;
    lines.push({
      itemId: it.id,
      label: it.label,
      upc: k.upc,
      quantity: it.quantity,
      price: p ? (p.promo && p.regular && p.promo < p.regular ? p.promo : p.regular ?? p.promo) : null,
      warnings,
      selected: warnings.length === 0,
      outOfStock: k.stockLevel === 'TEMPORARILY_OUT_OF_STOCK',
    });
  }
  return {lines, notSent};
}

/** Estimated total of the selected lines with known prices. */
export function estimateTotal(lines: CartLine[]): {total: number; unpriced: number} {
  let total = 0;
  let unpriced = 0;
  for (const l of lines.filter(x => x.selected)) {
    if (l.price == null) {
      unpriced++;
    } else {
      total += l.price * l.quantity;
    }
  }
  return {total: Math.round(total * 100) / 100, unpriced};
}
