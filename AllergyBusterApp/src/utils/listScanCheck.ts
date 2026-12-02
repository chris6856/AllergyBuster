import {ProductRecord} from '../types/product';
import {APPROVAL_LABELS, ApprovalStatus} from '../types/pantry';
import {matchProfile, profileLabel} from './allergenMatching';
import {findHazards} from '../analysis/hazards';
import {Finding} from '../analysis/types';

export type ListScanVerdict =
  /** Add automatically: nothing in the user's warnings applies. */
  | 'add'
  /** Add automatically, but say clearly what we don't know. */
  | 'add_with_note'
  /** Don't add automatically: show the warning and let the user decide. */
  | 'warn';

export interface ListScanExtras {
  /** FDA recalls naming this exact barcode. */
  recalls?: {classification: string; status: string; reason: string}[];
  /** Medicine Check findings for this product's label against the user's medicines. */
  medicineFindings?: Finding[];
  /** The product is a drug, the user has medicines, but no FDA label was found. */
  medicineLabelMissing?: boolean;
}

export interface ListScanAssessment {
  verdict: ListScanVerdict;
  /** Short, user-facing reasons, most serious first. */
  reasons: string[];
  /** Shown whenever medicines were involved (M19: always with a disclaimer). */
  disclaimer?: string;
}

export const MEDICINE_DISCLAIMER =
  "This checks what the product's label says about your medicines. It isn't a complete interaction check or medical advice. Ask your pharmacist.";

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
  extras: ListScanExtras = {},
): ListScanAssessment {
  const reasons: string[] = [];
  // An FDA recall naming this exact barcode comes first.
  for (const r of (extras.recalls ?? []).slice(0, 1)) {
    reasons.push(`FDA recall (${r.classification}, ${r.status}): ${r.reason}`);
  }
  // Medicine Check (M19): the product's FDA label warns about one of the
  // user's medicines, or shares an active ingredient with one.
  const medWarnings = (extras.medicineFindings ?? []).filter(x => x.level === 'alert' || x.level === 'caution');
  for (const f of medWarnings.slice(0, 2)) {
    reasons.push(f.title);
  }
  const disclaimer = medWarnings.length || extras.medicineLabelMissing ? MEDICINE_DISCLAIMER : undefined;
  const withDisclaimer = (a: ListScanAssessment): ListScanAssessment => (disclaimer ? {...a, disclaimer} : a);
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
    return withDisclaimer({verdict: 'warn', reasons});
  }

  const notes: string[] = [];
  const hasData = record.completeness.hasIngredients || record.completeness.hasAllergenTags;
  if (!hasData) {
    notes.push('No ingredient information yet. Check the label.');
  }
  if (extras.medicineLabelMissing) {
    notes.push("Couldn't find its FDA label to check against your medicines. Ask your pharmacist.");
  }
  return notes.length ? withDisclaimer({verdict: 'add_with_note', reasons: notes}) : {verdict: 'add', reasons: []};
}
