import {httpClient} from './http';
import {MedicineCandidate} from '../types/medicine';

/**
 * NLM RxNav (RxNorm + RxClass), free public APIs. Only the medicine name
 * the user types (or an RxNorm id) is sent; nothing that identifies them.
 * https://lhncbc.nlm.nih.gov/RxNav/APIs/
 */
const BASE = 'https://rxnav.nlm.nih.gov/REST';

async function get<T>(path: string, params?: Record<string, string>): Promise<T> {
  const res = await httpClient.get<T>(`${BASE}${path}`, {params, timeout: 15000});
  return res.data;
}

// ── Response parsing (pure, unit-tested) ─────────────────────────────────────

export function parseSpelling(d: any): string[] {
  return d?.suggestionGroup?.suggestionList?.suggestion ?? [];
}

export function parseRxcui(d: any): string | null {
  return d?.idGroup?.rxnormId?.[0] ?? null;
}

export function parseProperties(d: any): {rxcui: string; name: string; tty: string} | null {
  const p = d?.properties;
  return p ? {rxcui: String(p.rxcui), name: String(p.name), tty: String(p.tty)} : null;
}

/** Ingredient concepts (IN / MIN) from /rxcui/{id}/related.json?tty=IN+MIN. */
// Note: pass tty as 'IN MIN' (space). The HTTP client encodes a space as '+',
// which RxNav reads as a separator; a literal '+' becomes %2B and RxNav
// answers "Path or Query Parameter error" (brand names like Eliquis failed).
export function parseRelatedIngredients(d: any): {rxcui: string; name: string}[] {
  const groups: any[] = d?.relatedGroup?.conceptGroup ?? [];
  const out: {rxcui: string; name: string}[] = [];
  for (const g of groups) {
    for (const c of g?.conceptProperties ?? []) {
      out.push({rxcui: String(c.rxcui), name: String(c.name)});
    }
  }
  return out;
}

/** FDA Established Pharmacologic Class names from RxClass byRxcui. */
export function parseEpcClasses(d: any): string[] {
  const items: any[] = d?.rxclassDrugInfoList?.rxclassDrugInfo ?? [];
  return [...new Set(items.map(x => String(x?.rxclassMinConceptItem?.className ?? '')).filter(Boolean))];
}

// ── API ─────────────────────────────────────────────────────────────────────

/**
 * Medicines matching what the user typed: the exact name first, then
 * spelling suggestions ("sotolol" → sotalol). The user always confirms;
 * a suggestion can be a non-drug ("solotal" → solketal, a solvent), so
 * nothing is ever picked automatically.
 */
export async function searchMedicines(term: string): Promise<MedicineCandidate[]> {
  const q = term.trim();
  if (q.length < 2) {
    return [];
  }
  const [exact, spelling] = await Promise.all([
    get<any>('/rxcui.json', {name: q, search: '2'}).then(parseRxcui).catch(() => null),
    get<any>('/spellingsuggestions.json', {name: q}).then(parseSpelling).catch(() => [] as string[]),
  ]);
  const out: MedicineCandidate[] = [];
  if (exact) {
    out.push({rxcui: exact, name: q, match: 'exact'});
  }
  const others = spelling.filter(s => s.toLowerCase() !== q.toLowerCase()).slice(0, 4);
  const resolved = await Promise.all(
    others.map(async s => {
      const id = await get<any>('/rxcui.json', {name: s, search: '2'}).then(parseRxcui).catch(() => null);
      return id ? ({rxcui: id, name: s, match: 'suggested'} as MedicineCandidate) : null;
    }),
  );
  for (const r of resolved) {
    if (r && !out.some(o => o.rxcui === r.rxcui)) {
      out.push(r);
    }
  }
  return out;
}

/**
 * Details to store for a confirmed medicine: its RxNorm name, active
 * ingredients and drug classes (for brand names, the classes of each
 * ingredient).
 */
export async function resolveMedicine(rxcui: string): Promise<{name: string; ingredients: string[]; classes: string[]}> {
  const props = parseProperties(await get<any>(`/rxcui/${rxcui}/properties.json`));
  let ingredients: {rxcui: string; name: string}[] = [];
  if (props && (props.tty === 'IN' || props.tty === 'MIN' || props.tty === 'PIN')) {
    ingredients = [{rxcui: props.rxcui, name: props.name}];
  } else {
    ingredients = parseRelatedIngredients(await get<any>(`/rxcui/${rxcui}/related.json`, {tty: 'IN MIN'}));
  }
  const classLists = await Promise.all(
    ingredients.map(i =>
      get<any>('/rxclass/class/byRxcui.json', {rxcui: i.rxcui, relaSource: 'FDASPL', relas: 'has_EPC'})
        .then(parseEpcClasses)
        .catch(() => [] as string[]),
    ),
  );
  return {
    name: props?.name ?? ingredients[0]?.name ?? rxcui,
    ingredients: ingredients.map(i => i.name.toLowerCase()),
    classes: [...new Set(classLists.flat())],
  };
}
