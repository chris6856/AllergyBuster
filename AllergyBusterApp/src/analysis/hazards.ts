import hazardData from '../data/hazards.json';
import {ProductCategory, ProductRecord} from '../types/product';
import {Finding, FindingLevel, InsightSection, worstLevel} from './types';

/**
 * Hazard lists (2.0 M8): ingredients matched against official lists built
 * by scripts/build-hazard-data.mjs. Exact normalised name or CAS number
 * only; never partial or fuzzy matches, which cause false alarms.
 */
type SourceId = 'eu_annex_ii' | 'eu_annex_iii' | 'eu_annex_v' | 'prop65';

interface HazardEntry {
  source: SourceId;
  ref?: string;
  title: string;
  names: string[];
  cas: string[];
  level: FindingLevel;
  cmr?: string;
  limits?: string;
  warning?: string;
  toxicity?: string;
  qualifier?: string;
  listed?: string;
}

interface HazardSource {
  id: SourceId;
  name: string;
  url: string;
  updated?: string;
  license: string;
}

const DATA = hazardData as unknown as {meta: {generatedAt: string; sources: HazardSource[]}; entries: HazardEntry[]};

export const HAZARD_SOURCES = DATA.meta.sources;

// EU cosmetics rules regulate cosmetics, so they're applied to personal care
// products. Prop 65 covers consumer products generally.
const APPLIES_TO: Record<SourceId, ProductCategory[]> = {
  eu_annex_ii: ['personal_care'],
  eu_annex_iii: ['personal_care'],
  eu_annex_v: ['personal_care'],
  prop65: ['food', 'personal_care', 'household', 'other'],
};

/** Must match normName() in scripts/build-hazard-data.mjs. */
export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(inn\)|\(innm\)|\(usan\)/g, '')
    .replace(/[‐-―]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:*-]+|[\s,.;:*]+$/g, '')
    .trim();
}

const CAS_RE = /\b\d{2,7}-\d{2}-\d\b/g;

let index: {byName: Map<string, number[]>; byCas: Map<string, number[]>} | null = null;
function getIndex() {
  if (index) {
    return index;
  }
  const byName = new Map<string, number[]>();
  const byCas = new Map<string, number[]>();
  const add = (m: Map<string, number[]>, k: string, i: number) => {
    const list = m.get(k);
    if (list) {
      list.push(i);
    } else {
      m.set(k, [i]);
    }
  };
  DATA.entries.forEach((e, i) => {
    e.names.forEach(n => add(byName, n, i));
    e.cas.forEach(c => add(byCas, c, i));
  });
  index = {byName, byCas};
  return index;
}

/**
 * Splits an ingredient list on commas, semicolons and newlines outside
 * parentheses, keeping commas between digits ("1,4-dioxane"). A plain loop
 * instead of a lookbehind regex, which not every Hermes version supports.
 */
export function splitIngredients(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') {
      depth++;
    } else if ((c === ')' || c === ']') && depth > 0) {
      depth--;
    }
    const betweenDigits = c === ',' && /\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? '');
    if (depth === 0 && (c === ';' || c === '\n' || (c === ',' && !betweenDigits))) {
      parts.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  parts.push(cur);
  return parts.map(p => p.trim()).filter(Boolean);
}

/**
 * Candidate ingredient names from an ingredient list: each comma/semicolon
 * item, plus text inside parentheses ("aqua (water)" → "aqua (water)",
 * "aqua", "water"). Percentages and leading "and" are removed.
 */
export function ingredientCandidates(text: string): string[] {
  const out = new Set<string>();
  for (const raw of splitIngredients(text)) {
    const item = raw.replace(/\b\d+(\.\d+)?\s*%/g, '').replace(/^\s*(and|&)\s+/i, '');
    const whole = normName(item);
    if (whole.length >= 3) {
      out.add(whole);
    }
    const outside = normName(item.replace(/\([^)]*\)/g, ''));
    if (outside.length >= 3) {
      out.add(outside);
    }
    for (const m of item.matchAll(/\(([^)]*)\)/g)) {
      for (const inner of splitIngredients(m[1])) {
        const n = normName(inner);
        if (n.length >= 3) {
          out.add(n);
        }
      }
    }
  }
  return [...out];
}

export interface HazardMatch {
  entry: HazardEntry;
  matched: string;
}

export function findHazards(p: ProductRecord): HazardMatch[] {
  const text = p.ingredientsText;
  if (!text) {
    return [];
  }
  const {byName, byCas} = getIndex();
  const seen = new Map<number, string>();
  for (const cand of ingredientCandidates(text)) {
    for (const i of byName.get(cand) ?? []) {
      if (!seen.has(i)) {
        seen.set(i, cand);
      }
    }
  }
  for (const cas of text.match(CAS_RE) ?? []) {
    for (const i of byCas.get(cas) ?? []) {
      if (!seen.has(i)) {
        seen.set(i, `CAS ${cas}`);
      }
    }
  }
  return [...seen.entries()]
    .map(([i, matched]) => ({entry: DATA.entries[i], matched}))
    .filter(m => APPLIES_TO[m.entry.source].includes(p.category));
}

function sourceRef(e: HazardEntry) {
  const src = HAZARD_SOURCES.find(s => s.id === e.source);
  return src ? {name: src.name, url: src.url, date: src.updated} : undefined;
}

function cmrText(cmr: string): string {
  return cmr
    .split(',')
    .map(c => c.trim())
    .filter(Boolean)
    .map(c => c.replace(/^(Carcinogenic|Mutagenic|Reprotoxic) Cat\. (\w+)/i, (_, kind: string, cat: string) =>
      `${kind.toLowerCase() === 'reprotoxic' ? 'toxic for reproduction' : kind.toLowerCase()} (category ${cat})`))
    .join(', ');
}

/** OEHHA's "cancer", "developmental, female, male" → readable wording. */
export function prop65Toxicity(t: string): string {
  const map: Record<string, string> = {
    cancer: 'cancer',
    developmental: 'developmental toxicity',
    female: 'female reproductive toxicity',
    male: 'male reproductive toxicity',
  };
  const parts = t
    .toLowerCase()
    .split(',')
    .map(x => x.trim())
    .filter(Boolean)
    .map(x => map[x] ?? x);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? '';
}

const NOT_THE_DOSE ='A listing describes the substance, not the amount in this product.';

export function toFinding(m: HazardMatch): Finding {
  const e = m.entry;
  const source = sourceRef(e);
  switch (e.source) {
    case 'eu_annex_ii':
      return {
        id: `hazard-${e.source}-${e.ref}`,
        level: e.level,
        title: `Banned in EU cosmetics: ${e.title}`,
        detail: [
          e.cmr ? `The EU classifies it as ${cmrText(e.cmr)}.` : undefined,
          `EU Cosmetics Regulation, Annex II, entry ${e.ref}.`,
          NOT_THE_DOSE,
        ].filter(Boolean).join(' '),
        source,
      };
    case 'eu_annex_iii':
      return {
        id: `hazard-${e.source}-${e.ref}`,
        level: e.level,
        title: `Restricted in EU cosmetics: ${e.title}`,
        detail: [e.limits && `Allowed with limits: ${e.limits}.`, e.warning && `Required wording: ${e.warning}`, `Annex III, entry ${e.ref}.`]
          .filter(Boolean)
          .join(' '),
        source,
      };
    case 'eu_annex_v':
      return {
        id: `hazard-${e.source}-${e.ref}`,
        level: e.level,
        title: `EU-regulated preservative: ${e.title}`,
        detail: [e.limits && `Allowed with limits: ${e.limits}.`, `Annex V, entry ${e.ref}.`].filter(Boolean).join(' '),
        source,
      };
    case 'prop65':
      return {
        id: `hazard-prop65-${normName(e.title)}`,
        level: e.level,
        title: `California Prop 65: ${e.title}`,
        detail: [
          e.toxicity && `Listed as known to the State of California to cause ${prop65Toxicity(e.toxicity)}.`,
          e.qualifier && `The listing applies to: ${e.qualifier}.`,
          NOT_THE_DOSE,
        ].filter(Boolean).join(' '),
        source,
      };
  }
}

/** Hazard Lists section, or null when no list applies to this category. */
export function analyzeHazards(p: ProductRecord): InsightSection | null {
  const applicable = HAZARD_SOURCES.filter(s => APPLIES_TO[s.id].includes(p.category));
  if (applicable.length === 0) {
    return null;
  }
  const base = {id: 'hazards' as const, title: 'Hazard Lists'};
  const LABELS: Record<SourceId, string> = {
    eu_annex_ii: 'EU cosmetic bans',
    eu_annex_iii: 'EU cosmetic restrictions',
    eu_annex_v: 'EU preservative limits',
    prop65: 'California Prop 65',
  };
  const listNames = applicable.map(s => LABELS[s.id]);
  if (!p.ingredientsText) {
    return {...base, summary: 'No ingredient list to check against hazard lists.', status: 'insufficient_information', level: 'info', findings: []};
  }
  const order: FindingLevel[] = ['alert', 'caution', 'info', 'ok'];
  const findings = findHazards(p).map(toFinding).sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  if (findings.length === 0) {
    return {
      ...base,
      summary: `No ingredients found on the lists checked (${listNames.join(', ')})`,
      status: 'reviewed_no_concern',
      level: 'ok',
      findings: [],
    };
  }
  const serious = findings.filter(f => f.level === 'alert' || f.level === 'caution').length;
  return {
    ...base,
    summary: serious
      ? `${serious} ingredient${serious === 1 ? '' : 's'} on a hazard or ban list`
      : `${findings.length} ingredient${findings.length === 1 ? '' : 's'} with EU usage limits`,
    status: 'documented',
    level: worstLevel(findings.map(f => f.level)),
    findings,
  };
}
