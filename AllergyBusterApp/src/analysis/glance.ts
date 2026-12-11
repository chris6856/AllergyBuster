import {ProductRecord} from '../types/product';
import {InsightSection} from './types';
import {productAdditives} from './additiveDetect';
import {lookupAdditive} from './additives';

/**
 * "At a glance" (2.0, owner request 2026-12-04): one color for the whole
 * product, based on the user's own settings. It is not a safety rating:
 *   red   = something the user must know: their allergen, an FDA recall,
 *           a hazard-list ingredient, a medicine or label warning
 *   amber = goes against their preferences: additives (any), ultra-processed,
 *           over their limits, "may contain" their allergen, other cautions
 *   green = nothing they asked about was found
 *   grey  = not enough information to say
 */
export type GlanceLevel = 'red' | 'amber' | 'green' | 'grey';

export interface Glance {
  level: GlanceLevel;
  title: string;
  /** Short reasons, most serious first (at most 3). */
  reasons: string[];
}

export interface GlanceExtras {
  recalls?: {id: string; classification: string; reason: string}[];
}

const RED_SECTIONS = new Set(['allergy', 'hazards', 'medicines', 'warnings']);

const TITLES: Record<GlanceLevel, string> = {
  red: 'Warning for you',
  amber: 'Check before you buy',
  green: 'Nothing flagged for you',
  grey: 'Not enough information',
};

/** "3 additives: Powdered cellulose, Natamycin, Annatto" */
export function additivesReason(p: ProductRecord): string | null {
  const codes = productAdditives(p.additives, p.ingredientsText);
  if (!codes.length) {
    return null;
  }
  const names = codes.map(c => lookupAdditive(c)?.name).filter((n): n is string => !!n);
  const shown = names.slice(0, 3).join(', ');
  return `${codes.length} additive${codes.length === 1 ? '' : 's'}${shown ? `: ${shown}${names.length > 3 ? '…' : ''}` : ''}`;
}

export function computeGlance(p: ProductRecord, sections: InsightSection[], extras: GlanceExtras = {}): Glance {
  const red: string[] = [];
  const amber: string[] = [];

  for (const r of extras.recalls ?? []) {
    red.push(`FDA recall (${r.classification}): ${r.reason}`);
  }
  for (const s of sections) {
    if (s.level === 'alert' && RED_SECTIONS.has(s.id)) {
      red.push(s.summary);
    } else if (s.id === 'allergy') {
      // The allergy card is also "caution" for allergens the user doesn't
      // have, or for missing data. Only "may contain YOUR allergens" counts.
      const mine = s.findings.find(f => f.level === 'caution' && /your allergens/i.test(f.title));
      if (mine) {
        amber.push(mine.title);
      }
    } else if (s.level === 'alert' || s.level === 'caution') {
      amber.push(s.summary);
    }
  }
  // "Nothing flagged" needs an actual ingredient list, not just allergen tags.
  const hasData = p.completeness.hasIngredients;
  if (p.category === 'food' && hasData && sections.some(s => s.id === 'additives')) {
    const a = additivesReason(p);
    if (a && !amber.some(x => /additive/i.test(x))) {
      amber.push(a);
    }
  }
  if (p.category === 'food' && p.novaGroup === 4) {
    amber.push('Ultra-processed (NOVA group 4)');
  }

  const level: GlanceLevel = red.length ? 'red' : amber.length ? 'amber' : hasData ? 'green' : 'grey';
  const reasons = [...new Set([...red, ...amber])].slice(0, 3);
  return {
    level,
    title: TITLES[level],
    reasons: level === 'grey' ? ['No ingredient list yet. Scan the label to check.'] : reasons,
  };
}
