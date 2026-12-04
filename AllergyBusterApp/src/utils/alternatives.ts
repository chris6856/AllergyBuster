import {ProductRecord} from '../types/product';
import {productAdditives} from '../analysis/additiveDetect';
import {matchProfile} from './allergenMatching';

/**
 * "Simpler alternatives" (2.0, owner request 2026-12-04): products in the
 * same category that are better for this user by the app's own measures:
 * none of their allergens, fewer additives, less processed. Never "safer"
 * or "healthier" in general; the reasons say exactly what's different.
 */
export interface Alternative {
  record: ProductRecord;
  reasons: string[];
  /** One of the user's own approved products. */
  yours: boolean;
}

/** Categories too broad to compare within. */
const TOO_BROAD = new Set([
  'en:foods', 'en:beverages', 'en:plant-based-foods-and-beverages', 'en:plant-based-foods', 'en:snacks',
  'en:dairies', 'en:groceries', 'en:meals', 'en:sweet-snacks', 'en:salty-snacks', 'en:condiments',
  'en:fermented-foods', 'en:fermented-milk-products', 'en:breakfasts', 'en:desserts',
]);

/**
 * Categories that describe a product's form or state rather than what it
 * is ("grated cheese" would suggest Parmesan for shredded cheddar). They are
 * searched only after the "what it is" categories.
 */
const FORM_CATEGORIES = new Set([
  'en:grated-cheese', 'en:shredded-cheeses', 'en:sliced-cheeses', 'en:cheese-slices', 'en:cheese-sticks',
  'en:frozen-foods', 'en:canned-foods', 'en:dried-products', 'en:refrigerated-foods', 'en:organic-foods',
  'en:sliced-breads', 'en:frozen-desserts', 'en:snack-packs',
]);

/**
 * Category tags to search, closest match first. OFF lists categories from
 * general to specific, so the last ones are the closest; form categories
 * go after the rest.
 */
export function comparableCategories(p: ProductRecord, max = 2): string[] {
  const specificFirst = p.categoryTags.filter(t => t.startsWith('en:') && !TOO_BROAD.has(t)).reverse();
  return [...specificFirst.filter(t => !FORM_CATEGORIES.has(t)), ...specificFirst.filter(t => FORM_CATEGORIES.has(t))].slice(0, max);
}

interface Measures {
  additives: number;
  nova: number | null;
}

function measures(p: ProductRecord): Measures {
  return {additives: productAdditives(p.additives, p.ingredientsText).length, nova: p.novaGroup};
}

function hasData(p: ProductRecord): boolean {
  return p.completeness.hasIngredients;
}

const key = (p: ProductRecord) => p.gtin ?? `${p.brand}|${p.name}`.toLowerCase();

function reasonsVs(alt: Measures, cur: Measures): string[] {
  const r: string[] = [];
  if (alt.additives < cur.additives) {
    r.push(alt.additives === 0 ? `No additives (this one has ${cur.additives})` : `${alt.additives} additive${alt.additives === 1 ? '' : 's'} (this one has ${cur.additives})`);
  }
  if (alt.nova != null && cur.nova != null && alt.nova < cur.nova) {
    r.push(`Less processed (NOVA ${alt.nova} vs ${cur.nova})`);
  }
  return r;
}

/**
 * Ranks candidates against the current product. A candidate qualifies only
 * if it has an ingredient list, contains none of the user's allergens (not
 * even "may contain"), and is better on at least one measure without being
 * worse on the other. The user's approved products come first.
 */
export function rankAlternatives(
  current: ProductRecord,
  candidates: ProductRecord[],
  profileKeys: string[],
  approved: ProductRecord[] = [],
  limit = 5,
): Alternative[] {
  const cur = measures(current);
  const seen = new Set<string>([key(current)]);
  const pick = (list: ProductRecord[], yours: boolean) => {
    const out: (Alternative & {m: Measures; order: number})[] = [];
    list.forEach((p, order) => {
      if (seen.has(key(p)) || !hasData(p)) {
        return;
      }
      const allergens = matchProfile(p.allergens, profileKeys);
      if (allergens.declared.length || allergens.traces.length) {
        return;
      }
      const m = measures(p);
      const worse = m.additives > cur.additives || (m.nova != null && cur.nova != null && m.nova > cur.nova);
      const reasons = reasonsVs(m, cur);
      if (worse || !reasons.length) {
        return;
      }
      seen.add(key(p));
      out.push({record: p, reasons, yours, m, order});
    });
    return out.sort((a, b) => a.m.additives - b.m.additives || (a.m.nova ?? 5) - (b.m.nova ?? 5) || a.order - b.order);
  };
  return [...pick(approved, true), ...pick(candidates, false)].slice(0, limit).map(({record, reasons, yours}) => ({record, reasons, yours}));
}
