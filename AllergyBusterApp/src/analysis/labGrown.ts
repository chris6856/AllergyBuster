import {ProductRecord, SOURCE_LABELS} from '../types/product';
import {Finding, InsightSection} from './types';

/**
 * Lab-grown and precision-fermented foods (2.1). Facts only, from the
 * product's own name, ingredient list and brand: no safety claims.
 *
 *  - Cell-cultivated meat and seafood: grown from animal cells. USDA (meat,
 *    poultry) and FDA (seafood) require the label to say so, e.g.
 *    "cell-cultivated chicken".
 *  - Precision fermentation: microbes make an animal protein (whey, casein,
 *    egg white) or another ingredient such as soy leghemoglobin ("heme").
 *    Animal-free dairy proteins are the same proteins as in milk, so they
 *    are a milk allergen.
 *  - Mycoprotein: protein from a fungus grown by fermentation in tanks.
 */

const USDA_CELL = {name: 'USDA Food Safety and Inspection Service: labeling of cell-cultivated meat and poultry'};
const FDA_CULTURED = {
  name: 'FDA: Human Food Made with Cultured Animal Cells',
  url: 'https://www.fda.gov/food/food-ingredients-packaging/human-food-made-cultured-animal-cells',
};

const ANIMAL = '(meat|chicken|poultry|beef|pork|lamb|duck|turkey|salmon|tuna|fish|seafood|shrimp|animal fat|pork fat|chicken fat|fat)';

/** Label wording for meat or seafood grown from animal cells. */
const CELL_TERMS: RegExp[] = [
  /\bcell[\s-]*(cultivated|cultured|based|grown)\b/i,
  new RegExp(`\\b(cultivated|cultured)\\s+${ANIMAL}\\b`, 'i'),
  /\blab[\s-]*(grown|made|cultured)\b/i,
  /\bcultivated[\s-]*meat\b/i,
];

/** Animal proteins or ingredients made by microbes (precision fermentation). */
const FERMENT_TERMS: {re: RegExp; what: string; milk?: boolean; egg?: boolean}[] = [
  {re: /\b(non[\s-]*animal|animal[\s-]*free)\s+(whey|beta[\s-]*lactoglobulin|dairy|milk|casein)(\s+protein)?\b/i, what: 'animal-free dairy protein', milk: true},
  {re: /\b(non[\s-]*animal|animal[\s-]*free)\s+eggs?(\s+whites?)?(\s+proteins?)?\b/i, what: 'animal-free egg protein', egg: true},
  {re: /\bbeta[\s-]*lactoglobulin\b/i, what: 'beta-lactoglobulin (whey protein)', milk: true},
  {re: /\bprecision[\s-]*ferment(ation|ed)\b/i, what: 'an ingredient made by precision fermentation'},
  {re: /\b(soy\s+)?leghemoglobin\b/i, what: 'soy leghemoglobin ("heme"), made by fermentation'},
  {re: /\byeast[\s-]*derived\s+proteins?\b|\bproteins?\s+(derived\s+)?from\s+yeast\b/i, what: 'protein made by yeast'},
  {re: /\bflora[\s-]*based\b/i, what: 'a "flora-based" (microbe-made) ingredient'},
];

const MYCO = /\bmycoprotein\b/i;

/**
 * Companies whose products, as far as we know, are all cell-cultivated or
 * precision-fermented. Used only when the label text doesn't already say
 * so, and reported as a prompt to check the label.
 */
export const LAB_GROWN_BRANDS: {brand: RegExp; name: string; kind: string}[] = [
  {brand: /\bupside\s*foods?\b/i, name: 'UPSIDE Foods', kind: 'cell-cultivated meat'},
  {brand: /\bgood\s*meat\b/i, name: 'GOOD Meat', kind: 'cell-cultivated meat'},
  {brand: /\bwildtype\b/i, name: 'Wildtype', kind: 'cell-cultivated seafood'},
  {brand: /\bmission\s*barns\b/i, name: 'Mission Barns', kind: 'cell-cultivated pork fat'},
  {brand: /\bperfect\s*day\b/i, name: 'Perfect Day', kind: 'animal-free dairy protein'},
  {brand: /\bbored\s*cow\b/i, name: 'Bored Cow', kind: 'animal-free dairy protein'},
  {brand: /\b(the\s*)?every\s*(company|co\.?)\b/i, name: 'The EVERY Company', kind: 'animal-free egg protein'},
];

export interface LabGrownMatch {
  cell: boolean;
  fermented: {what: string; milk: boolean; egg: boolean}[];
  mycoprotein: boolean;
  brand: {name: string; kind: string} | null;
}

/** What the product's name, ingredient list and brand say. */
export function labGrownIn(p: Pick<ProductRecord, 'name' | 'brand' | 'ingredientsText'> & {labelText?: string}): LabGrownMatch {
  // The whole label photo too: claims like "made with precision fermentation"
  // are often printed outside the ingredient list.
  const text = `${p.name ?? ''}\n${p.ingredientsText ?? ''}\n${p.labelText ?? ''}`;
  const cell = CELL_TERMS.some(re => re.test(text));
  const seen = new Set<string>();
  const fermented: LabGrownMatch['fermented'] = [];
  for (const t of FERMENT_TERMS) {
    if (t.re.test(text) && !seen.has(t.what)) {
      // "beta-lactoglobulin" alone is redundant next to "animal-free whey".
      if (t.what.startsWith('beta-lactoglobulin') && fermented.some(f => f.milk)) {
        continue;
      }
      seen.add(t.what);
      fermented.push({what: t.what, milk: !!t.milk, egg: !!t.egg});
    }
  }
  const mycoprotein = MYCO.test(text);
  const b = LAB_GROWN_BRANDS.find(x => x.brand.test(p.brand ?? '') || x.brand.test(p.name ?? ''));
  return {cell, fermented, mycoprotein, brand: b ? {name: b.name, kind: b.kind} : null};
}

export function analyzeLabGrown(p: ProductRecord): InsightSection {
  const base = {id: 'labgrown' as const, title: 'Lab-grown & precision-fermented'};
  const productSource = {name: p.ingredientsSource === 'label_photo' ? 'Your label photo' : SOURCE_LABELS[p.source]};
  const m = labGrownIn(p);
  const findings: Finding[] = [];

  if (m.cell) {
    findings.push({
      id: 'labgrown-cell',
      level: 'caution',
      title: 'Lab-grown (cell-cultivated) meat or seafood',
      detail:
        'The product says it is grown from animal cells rather than raised and slaughtered. In the US, its label must say so (for example "cell-cultivated chicken"). Several US states have banned or restricted its sale.',
      source: /salmon|tuna|fish|seafood|shrimp/i.test(`${p.name} ${p.ingredientsText} ${p.labelText ?? ''}`) ? FDA_CULTURED : USDA_CELL,
    });
  }
  for (const [i, f] of m.fermented.entries()) {
    findings.push({
      id: `labgrown-ferment-${i}`,
      level: 'caution',
      title: `Made by precision fermentation: ${f.what}`,
      detail: f.milk
        ? 'Microbes were used to make this milk protein instead of cows. It is the same protein found in milk, so it is a milk allergen even though the product is "animal-free" and may be lactose-free.'
        : f.egg
          ? 'Microbes were used to make this egg protein instead of hens. It is the same protein found in eggs, so it is an egg allergen even though the product is "animal-free".'
          : 'Microbes (such as yeast) were used to make this ingredient in fermentation tanks.',
      source: productSource,
    });
  }
  if (m.mycoprotein) {
    findings.push({
      id: 'labgrown-myco',
      level: 'info',
      title: 'Contains mycoprotein',
      detail: 'A protein made by growing a fungus in fermentation tanks. Some people react to it; the label usually carries a warning.',
      source: productSource,
    });
  }
  if (m.brand && !m.cell && !m.fermented.length) {
    findings.push({
      id: 'labgrown-brand',
      level: 'info',
      title: `${m.brand.name} makes ${m.brand.kind}`,
      detail: "The ingredient list we have doesn't say so. Check the package.",
      source: productSource,
    });
  }

  if (!findings.length) {
    const text = p.ingredientsText || p.labelText;
    return {
      ...base,
      summary: text ? 'No lab-grown or precision-fermented ingredients found' : 'No ingredient list to check.',
      status: text ? 'reviewed_no_concern' : 'insufficient_information',
      level: text ? 'ok' : 'info',
      findings,
    };
  }
  const top = findings[0];
  return {
    ...base,
    summary: findings.map(f => f.title).join(' · '),
    status: top.level === 'caution' ? 'documented' : 'insufficient_information',
    level: top.level,
    findings,
  };
}
