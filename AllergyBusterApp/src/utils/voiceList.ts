/**
 * Voice list building (2.0 M17): turns a spoken (or typed) sentence like
 * "Add milk, a dozen eggs and two boxes of Cheerios" into list items with
 * quantities, then matches them to the user's approved products. Runs on
 * the device. The user always confirms before anything is added.
 */

export interface ParsedItem {
  /** What to put on the list, e.g. "eggs (dozen)". */
  label: string;
  quantity: number;
}

export interface ProductOption {
  gtin: string;
  label: string;
}

export interface VoiceItem extends ParsedItem {
  /** The approved product it matched, if exactly one did. */
  match: ProductOption | null;
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, couple: 2, few: 3, some: 1, another: 1,
};

/** Containers: the count is what matters ("two boxes of Cheerios" → 2 × Cheerios). */
const CONTAINERS = /^(box|boxes|bottle|bottles|can|cans|bag|bags|pack|packs|package|packages|carton|cartons|jar|jars|loaf|loaves|tub|tubs|bunch|bunches|container|containers|case|cases|roll|rolls|tube|tubes)$/;
/** Measures are kept in the label ("a gallon of milk" → "milk (gallon)"). */
const MEASURES: Record<string, string> = {
  dozen: 'dozen', gallon: 'gallon', gallons: 'gallon', pound: 'lb', pounds: 'lb', lb: 'lb', lbs: 'lb',
  ounce: 'oz', ounces: 'oz', oz: 'oz', liter: 'liter', liters: 'liter', litre: 'liter', litres: 'liter',
  quart: 'quart', quarts: 'quart', pint: 'pint', pints: 'pint',
};

/** Phrases that contain "and" but are one item. Saved product names are added at run time. */
export const COMMON_AND_ITEMS = ['mac and cheese', 'macaroni and cheese', 'salt and pepper', 'half and half', 'peanut butter and jelly', 'pork and beans', 'sour cream and onion', 'oil and vinegar'];

const LEADING = /^(?:(?:ok(?:ay)?|hey|please|and|also|then|so|um|uh)\s+)*(?:(?:can you|could you|please)\s+)?(?:add|get|buy|put|grab|pick up|i need|we need|i want|we want|need|let'?s get)?\s*/i;
const TRAILING = /\s*(?:to|on|onto|in)\s+(?:my|the|our)\s+(?:shopping\s+)?list\s*$|\s*please\s*$/i;

/** Stands in for "and" inside protected names while splitting (private-use character). */
const KEEP = '';

function protectAnds(text: string, phrases: string[]): string {
  let out = text;
  for (const p of phrases) {
    const lower = p.toLowerCase();
    if (!lower.includes(' and ')) {
      continue;
    }
    const at = out.toLowerCase().indexOf(lower);
    if (at >= 0) {
      out = out.slice(0, at) + out.slice(at, at + lower.length).replace(/ and /gi, ` ${KEEP} `) + out.slice(at + lower.length);
    }
  }
  return out;
}

function parsePart(part: string): ParsedItem | null {
  let words = part.trim().replace(LEADING, '').replace(TRAILING, '').split(/\s+/).filter(Boolean);
  let quantity = 1;
  let measure: string | null = null;

  const first = words[0]?.toLowerCase();
  if (first && /^\d{1,3}$/.test(first)) {
    quantity = Number(first);
    words = words.slice(1);
  } else if (first && first in NUMBER_WORDS) {
    quantity = NUMBER_WORDS[first];
    words = words.slice(1);
    if (first === 'a' && ['couple', 'few'].includes(words[0]?.toLowerCase())) {
      quantity = NUMBER_WORDS[words[0].toLowerCase()];
      words = words.slice(1);
    }
  }
  const unit = words[0]?.toLowerCase();
  if (unit && (CONTAINERS.test(unit) || unit in MEASURES)) {
    measure = unit in MEASURES ? MEASURES[unit] : null;
    words = words.slice(1);
    if (words[0]?.toLowerCase() === 'of') {
      words = words.slice(1);
    }
  } else if (words[0]?.toLowerCase() === 'of') {
    words = words.slice(1); // "a couple of apples"
  }
  const name = words.join(' ').replace(/[.!?]+$/, '').trim();
  if (!name) {
    return null;
  }
  return {label: measure ? `${name} (${measure})` : name, quantity: Math.min(Math.max(quantity, 1), 99)};
}

/** Splits a sentence into items. `knownItems` (e.g. saved product names) keeps "x and y" names whole. */
export function parseSpokenList(text: string, knownItems: string[] = []): ParsedItem[] {
  const protectedText = protectAnds(text.replace(/\s+/g, ' ').trim(), [...COMMON_AND_ITEMS, ...knownItems]);
  return protectedText
    .split(/\s*(?:,|;|\n|&|\band\b|\bplus\b|\balso\b|\bthen\b)\s*/i)
    .map(p => p.split(KEEP).join('and'))
    .map(parsePart)
    .filter((x): x is ParsedItem => x !== null);
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(w => (w.length > 3 && w.endsWith('es') && /(ch|sh|x|s|o)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));

/**
 * Matches each spoken item to an approved product when exactly one
 * product's name contains all the spoken words ("cheerios" → "General
 * Mills Cheerios"). Ambiguous or unknown items stay free text.
 */
export function matchItems(items: ParsedItem[], products: ProductOption[]): VoiceItem[] {
  const indexed = products.map(p => ({p, words: new Set(norm(p.label))}));
  return items.map(it => {
    const words = norm(it.label);
    const hits = words.length ? indexed.filter(x => words.every(w => x.words.has(w))) : [];
    return {...it, match: hits.length === 1 ? hits[0].p : null};
  });
}
