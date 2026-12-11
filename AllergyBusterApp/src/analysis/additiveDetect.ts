import additivesData from '../data/additives.json';
import {US_ADDITIVE_ALIASES} from './additiveNotes';

/**
 * Additives for a product (2.0): Open Food Facts' additive tags plus
 * additives found by name or E-number in the ingredient text, so label
 * photos and Kroger-only records (which have no tags) are covered too.
 */
const ITEMS = (additivesData as unknown as {items: Record<string, {name: string}>}).items;

/**
 * Additive names that are also everyday foods or words, so finding them in
 * an ingredient list doesn't mean the additive (e.g. amaranth grain vs the
 * E123 dye, caramel pieces vs caramel color).
 */
const NOT_BY_NAME = new Set([
  'amaranth', 'caramel', 'gelatine', 'gelatin', 'saffron', 'konjac', 'sandalwood', 'ethanol', 'gold', 'silver',
  'hydrogen', 'oxygen', 'nitrogen', 'helium', 'argon', 'chlorine', 'aluminium', 'glycine', 'leucine', 'alanin',
  'peptone', 'invertase', 'protease', 'lipase', 'alpha-amylase', 'carbonates', 'carbonate', 'fatty acids', 'fatty acid',
  'butane', 'propane', 'isobutane',
]);

const usSpelling = (s: string) => s.replace(/sulph/g, 'sulf').replace(/colour/g, 'color').replace(/oxidised/g, 'oxidized');

interface NameEntry {
  phrase: string;
  code: string;
}

let index: NameEntry[] | null = null;

/** Names (and simple variants) → tag, longest first. Built once. */
function nameIndex(): NameEntry[] {
  if (index) {
    return index;
  }
  const seen = new Map<string, string>();
  const add = (phrase: string, code: string) => {
    const p = phrase.trim().toLowerCase();
    if (p.length >= 3 && !NOT_BY_NAME.has(p) && !seen.has(p)) {
      seen.set(p, code);
    }
  };
  for (const [phrase, code] of Object.entries(US_ADDITIVE_ALIASES)) {
    add(phrase, code);
  }
  for (const [code, {name}] of Object.entries(ITEMS)) {
    const n = name.toLowerCase().trim();
    if (/^e\d/.test(n)) {
      continue; // names that are just codes are covered by the E-number match
    }
    // "Butylated hydroxyanisole (bha)" → the name without, and the part in, parentheses
    const inParens = /\(([^)]+)\)/.exec(n)?.[1];
    const base = n.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    for (const v of [base, usSpelling(base)]) {
      add(v, code);
      if (/[a-z]{4}s$/.test(v)) {
        add(v.slice(0, -1), code); // "lecithins" → "lecithin", "pectins" → "pectin"
      }
    }
    if (inParens && /^[a-z]{2,6}$/.test(inParens)) {
      add(inParens, code);
    }
  }
  index = [...seen.entries()].map(([phrase, code]) => ({phrase, code})).sort((a, b) => b.phrase.length - a.phrase.length);
  return index;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Additive tags found in ingredient text by name or E-number (no lookbehind: Hermes). */
export function additivesInText(ingredientsText: string): string[] {
  let text = ` ${ingredientsText.toLowerCase().replace(/\s+/g, ' ')} `;
  const found = new Set<string>();
  for (const {phrase, code} of nameIndex()) {
    if (!text.includes(phrase)) {
      continue;
    }
    const re = new RegExp(`([^a-z0-9])${escape(phrase)}(?=[^a-z0-9])`, 'g');
    if (re.test(text)) {
      found.add(code);
      // Blank it out so "cellulose gum" isn't also read as "cellulose".
      text = text.replace(new RegExp(`([^a-z0-9])${escape(phrase)}(?=[^a-z0-9])`, 'g'), (_m, pre: string) => pre + ' '.repeat(phrase.length));
    }
  }
  // E-numbers: "E460", "E 460ii", "E-330" (not "vitamin E 400 IU").
  const eRe = /([^a-z0-9])e[\s-]?(\d{3,4})([a-z]{0,4})(?=[^a-z0-9])/g;
  let m: RegExpExecArray | null;
  while ((m = eRe.exec(text))) {
    if (/vitamin\s*$/.test(text.slice(Math.max(0, m.index - 10), m.index + 1))) {
      continue;
    }
    const specific = `en:e${m[2]}${m[3]}`;
    const parent = `en:e${m[2]}`;
    if (ITEMS[specific]) {
      found.add(specific);
    } else if (ITEMS[parent]) {
      found.add(parent);
    }
  }
  return [...found];
}

/**
 * Tags plus text matches, de-duplicated, keeping only the most specific
 * code when both a parent and its sub-type are present (e460 + e460ii →
 * e460ii; e322 + e322i → e322i).
 */
export function productAdditives(tags: string[], ingredientsText: string): string[] {
  const all = [...new Set([...tags.map(t => t.toLowerCase()), ...(ingredientsText ? additivesInText(ingredientsText) : [])])];
  return all.filter(code => !all.some(other => other !== code && other.startsWith(code) && /^[a-z]+$/.test(other.slice(code.length))));
}
