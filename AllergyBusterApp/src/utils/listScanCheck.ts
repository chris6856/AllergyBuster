import {ProductRecord} from '../types/product';
import {APPROVAL_LABELS, ApprovalStatus} from '../types/pantry';
import {matchProfile, profileLabel} from './allergenMatching';
import {findHazards} from '../analysis/hazards';

export type ListScanVerdict =
  /** Add automatically: nothing in the user's warnings applies. */
  | 'add'
  /** Add automatically, but say clearly what we don't know. */
  | 'add_with_note'
  /** Don't add automatically: show the warning and let the user decide. */
  | 'warn';

export interface ListScanAssessment {
  verdict: ListScanVerdict;
  /** Short, user-facing reasons, most serious first. */
  reasons: string[];
}

/**
 * Warnings-first rule for scan-to-list (2.0 plan): a product is only added
 * without asking when none of the user's warnings apply. Contains / may
 * contain one of their allergens, a saved "Avoid" or "Needs review"
 * decision, or a "Recheck needed" product all require a choice.
 * Missing ingredient data is never presented as clean.
 */
export function assessForList(
  record: ProductRecord,
  profileKeys: string[],
  saved: {status: ApprovalStatus | null; recheckNeeded: boolean} | null,
  recalls: {classification: string; status: string; reason: string}[] = [],
): ListScanAssessment {
  const reasons: string[] = [];
  // An FDA recall naming this exact barcode comes first.
  for (const r of recalls.slice(0, 1)) {
    reasons.push(`FDA recall (${r.classification}, ${r.status}): ${r.reason}`);
  }
  const m = matchProfile(record.allergens, profileKeys);
  if (m.declared.length) {
    reasons.push(`Contains your allergens: ${m.declared.map(profileLabel).join(', ')}`);
  }
  if (m.traces.length) {
    reasons.push(`May contain your allergens: ${m.traces.map(profileLabel).join(', ')}`);
  }
  if (saved?.status === 'avoid' || saved?.status === 'needs_review') {
    reasons.push(`You marked it "${APPROVAL_LABELS[saved.status]}"`);
  }
  if (saved?.recheckNeeded) {
    reasons.push('Ingredients changed since you reviewed it');
  }
  // Warnings first: alert-level hazard listings (e.g. banned in EU cosmetics
  // with a carcinogen classification) also need a choice.
  for (const h of findHazards(record).filter(x => x.entry.level === 'alert').slice(0, 2)) {
    reasons.push(`On a hazard list: ${h.entry.title}`);
  }
  if (reasons.length) {
    return {verdict: 'warn', reasons};
  }

  const hasData = record.completeness.hasIngredients || record.completeness.hasAllergenTags;
  if (!hasData) {
    return {verdict: 'add_with_note', reasons: ['No ingredient information yet. Check the label.']};
  }
  return {verdict: 'add', reasons: []};
}
