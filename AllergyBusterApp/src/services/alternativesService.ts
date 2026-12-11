import {ProductRecord} from '../types/product';
import {searchCategory} from './openFoodFacts';
import {getProductByBarcode} from './productService';
import {Alternative, comparableCategories, rankAlternatives} from '../utils/alternatives';

const SHORTLIST = 8;

/**
 * Simpler alternatives for a product (2.0):
 *  1. popular U.S. products in its most specific category (Search-a-licious)
 *  2. a shortlist by additives and processing, from their ingredient text
 *  3. each shortlisted product fetched in full (allergen and "may contain"
 *     tags) and ranked again with the user's allergens. A product whose full
 *     record can't be fetched is dropped, never shown unverified.
 * The user's approved products in the same category come first.
 */
export async function findAlternatives(
  current: ProductRecord,
  profileKeys: string[],
  approved: ProductRecord[],
): Promise<Alternative[]> {
  const cats = comparableCategories(current);
  if (!cats.length) {
    return [];
  }
  const sameCategory = (p: ProductRecord) => p.categoryTags.some(t => cats.includes(t));
  const mine = approved.filter(sameCategory);

  for (const cat of cats) {
    let light: ProductRecord[] = [];
    try {
      light = await searchCategory(cat);
    } catch {
      continue;
    }
    // Shortlist without allergen data (it isn't in search results yet).
    const shortlist = rankAlternatives(current, light, [], [], SHORTLIST).map(a => a.record);
    const full = (
      await Promise.all(
        shortlist.map(p => (p.gtin ? getProductByBarcode(p.gtin).catch(() => null) : Promise.resolve(null))),
      )
    ).filter((p): p is ProductRecord => !!p && p.category === current.category);
    const ranked = rankAlternatives(current, full, profileKeys, mine);
    if (ranked.length >= 2 || cat === cats[cats.length - 1]) {
      return ranked;
    }
  }
  return rankAlternatives(current, [], profileKeys, mine);
}
