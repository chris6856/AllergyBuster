import {ShoppingListItem} from '../types/pantry';
import {itemWarnings} from './krogerCart';

/**
 * Which list items go to Instacart (2.1). Unlike the Kroger cart, free-text
 * items go too: Instacart searches by name. Saved products also send their
 * barcode so Instacart can find the exact product. Items with warnings
 * start unticked, as for Kroger.
 */
export interface InstacartLine {
  itemId: string;
  label: string;
  /** Barcode as saved (8–14 digits); the Worker converts it for Instacart. */
  upc: string | null;
  quantity: number;
  warnings: string[];
  selected: boolean;
}

export function buildInstacartLines(items: ShoppingListItem[]): InstacartLine[] {
  return items
    .filter(i => !i.checked && i.label.trim())
    .map(it => {
      const warnings = itemWarnings(it);
      return {
        itemId: it.id,
        label: it.label.trim(),
        upc: it.gtin && /^\d{8,14}$/.test(it.gtin) ? it.gtin : null,
        quantity: Math.max(1, it.quantity),
        warnings,
        selected: warnings.length === 0,
      };
    });
}
