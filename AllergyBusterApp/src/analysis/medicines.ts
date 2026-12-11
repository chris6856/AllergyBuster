import {Medicine} from '../types/medicine';
import {DrugLabel} from '../services/drugLabel';
import {Finding, FindingLevel, InsightSection, worstLevel} from './types';

/**
 * Medicine Check (2.0 M19): a product's FDA label (or a photographed Drug
 * Facts panel) checked against the user's medicines. Only the label's own
 * interaction sections are used, and each finding quotes them. This finds
 * what the label says; it is not a complete interaction check.
 */

/**
 * Plain-language groups that OTC labels name, mapped to FDA Established
 * Pharmacologic Class names (verified against RxClass, 2026-12-02).
 */
export const LABEL_GROUPS: {phrase: RegExp; label: string; classes: string[]}[] = [
  {phrase: /monoamine oxidase inhibitor|\bmaois?\b/i, label: 'MAOI', classes: ['Monoamine Oxidase Inhibitor']},
  {
    phrase: /blood[- ]thinn\w*|anticoagulant/i,
    label: 'blood thinner (anticoagulant)',
    classes: ['Vitamin K Antagonist', 'Factor Xa Inhibitor', 'Direct Thrombin Inhibitor', 'Anticoagulant'],
  },
  {
    phrase: /sedatives?|tranquili[sz]ers?/i,
    label: 'sedative or tranquilizer',
    classes: ['Benzodiazepine', 'gamma-Aminobutyric Acid A Receptor Positive Modulator', 'Barbiturate'],
  },
  {phrase: /diuretics?/i, label: 'diuretic', classes: ['Loop Diuretic', 'Thiazide Diuretic', 'Thiazide-like Diuretic', 'Potassium-sparing Diuretic']},
  {phrase: /\bnsaids?\b|nonsteroidal anti-?inflammatory/i, label: 'NSAID', classes: ['Nonsteroidal Anti-inflammatory Drug']},
  {phrase: /\bsteroid\b|corticosteroid/i, label: 'steroid', classes: ['Corticosteroid']},
  {phrase: /diabetes/i, label: 'diabetes medicine', classes: ['Biguanide', 'Sulfonylurea', 'Insulin']},
  {phrase: /\bgout\b/i, label: 'gout medicine', classes: ['Xanthine Oxidase Inhibitor']},
];

export interface LabelText {
  /** "Do not use" text: findings here are alerts. */
  doNotUse: string;
  /** "Ask a doctor or pharmacist before use if you are…" and "Drug interactions": cautions. */
  askFirst: string;
  /**
   * The general Warnings section: cautions. OTC pain relievers put the
   * blood-thinner warning here ("The chance [of stomach bleeding] is higher
   * if you… take a blood thinning (anticoagulant) or steroid drug"), not in
   * "Do not use" or "Ask a doctor", so without it Eliquis + Advil was missed.
   */
  warnings: string;
  /** Active ingredient names (lowercase). */
  substances: string[];
  sourceName: string;
  sourceUrl?: string;
  sourceDate?: string;
}

export function labelTextFromDrugLabel(l: DrugLabel): LabelText {
  return {
    doNotUse: l.sections.doNotUse,
    askFirst: [l.sections.askDoctorOrPharmacist, l.sections.drugInteractions].filter(Boolean).join(' '),
    warnings: l.sections.warnings,
    substances: l.substances,
    sourceName: `FDA label: ${l.brandName}`,
    sourceUrl: l.url,
    sourceDate: l.effectiveDate ?? undefined,
  };
}

/**
 * From a photographed Drug Facts panel: "Do not use …" and "Ask a doctor
 * or pharmacist before use if you are taking …" passages, and the active
 * ingredients. Returns null if the photo doesn't look like Drug Facts.
 */
export function labelTextFromDrugFactsPhoto(ocr: string): LabelText | null {
  if (!/drug facts|active ingredients?/i.test(ocr)) {
    return null;
  }
  const grab = (re: RegExp) => (re.exec(ocr)?.[0] ?? '').replace(/\s+/g, ' ');
  // "Active ingredient(s) (in each …) Purpose / Name dose …. Purpose" lines,
  // up to Uses / Warnings / Inactive ingredients.
  const active = /active ingredients?[^\n]*\n([\s\S]*?)(?=\n\s*(uses|warnings|inactive ingredients)\b|$)/i.exec(ocr)?.[1] ?? '';
  const substances = active
    .split('\n')
    .map(line =>
      line
        .replace(/\s*\.{2,}.*$/, '') // dot leader + purpose
        .replace(/\s+\d[\d.,]*\s*(mg|mcg|g|ml|%)\b.*$/i, '') // dose and anything after
        .replace(/\b(hbr|hcl|usp|hydrobromide|hydrochloride)\b/gi, '')
        .replace(/[,\s]+$/, '')
        .trim()
        .toLowerCase(),
    )
    .filter(s => s.length > 2 && !/^purposes?$/.test(s));
  return {
    doNotUse: grab(/do not use[\s\S]{0,400}?(?=ask a doctor|stop use|when using|keep out|directions|$)/i),
    askFirst: grab(/ask a doctor or pharmacist[\s\S]{0,400}?(?=stop use|when using|keep out|directions|$)/i),
    warnings: grab(/warnings?\b[\s\S]{0,3000}?(?=\bdirections\b|other information|inactive ingredients|$)/i),
    substances,
    sourceName: 'Your Drug Facts label photo',
  };
}

/** The sentence or bullet around a match, for quoting. */
function quote(text: string, index: number): string {
  const start = Math.max(text.lastIndexOf('.', index - 1), text.lastIndexOf('•', index - 1), -1) + 1;
  const endDot = text.indexOf('.', index);
  const end = endDot === -1 ? Math.min(text.length, index + 200) : endDot + 1;
  const q = text.slice(start, end).replace(/\s+/g, ' ').trim();
  return q.length > 260 ? `${q.slice(0, 257)}…` : q;
}

function wordRe(word: string): RegExp {
  return new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
}

export function checkMedicines(label: LabelText, meds: Medicine[]): Finding[] {
  const source = {name: label.sourceName, url: label.sourceUrl, date: label.sourceDate};
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const push = (f: Finding) => {
    if (!seen.has(f.id)) {
      seen.add(f.id);
      findings.push(f);
    }
  };
  const passages: {text: string; level: FindingLevel}[] = [
    {text: label.doNotUse, level: 'alert'},
    {text: label.askFirst, level: 'caution'},
    {text: label.warnings, level: 'caution'},
  ];

  for (const med of meds.filter(m => m.rxcui)) {
    // 1. Same active ingredient: possible double dose.
    for (const ing of med.ingredients) {
      if (label.substances.some(s => s === ing || s.startsWith(`${ing} `) || ing.startsWith(`${s} `))) {
        push({
          id: `med-dup-${med.id}-${ing}`,
          level: 'alert',
          title: `Same active ingredient as ${med.displayName}: ${ing}`,
          detail: 'Taking both could mean a double dose. Check with your pharmacist.',
          source,
        });
      }
    }
    for (const p of passages) {
      if (!p.text) {
        continue;
      }
      // 2. The label names one of the user's medicines' ingredients.
      for (const ing of med.ingredients) {
        const m = wordRe(ing).exec(p.text);
        if (m) {
          push({id: `med-name-${med.id}-${ing}`, level: p.level, title: `Label warning about ${ing} (${med.displayName})`, detail: `The label says: "${quote(p.text, m.index)}"`, source});
        }
      }
      // 3. The label names a group the medicine belongs to.
      for (const g of LABEL_GROUPS) {
        const m = g.phrase.exec(p.text);
        if (m && med.classes.some(c => g.classes.includes(c))) {
          push({
            id: `med-group-${med.id}-${g.label}`,
            level: p.level,
            // Labels name drug groups and sometimes conditions ("if you have
            // diabetes"), so this says "relevant to", not "interaction".
            title: `Label warning relevant to ${med.displayName} (${g.label})`,
            detail: `The label says: "${quote(p.text, m.index)}"`,
            source,
          });
        }
      }
    }
  }
  const order: FindingLevel[] = ['alert', 'caution', 'info', 'ok'];
  return findings.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
}

const DISCLAIMER =
  "This checks what this product's label says about your medicines. It isn't a complete interaction check or medical advice. Ask your pharmacist or doctor before combining medicines.";

export function analyzeMedicines(label: LabelText | null, meds: Medicine[]): InsightSection | null {
  if (meds.length === 0 || !label) {
    return null;
  }
  const base = {id: 'medicines' as const, title: 'Medicine Check'};
  const unrecognised = meds.filter(m => !m.rxcui).length;
  const findings = checkMedicines(label, meds);
  findings.push({id: 'med-disclaimer', level: 'info', title: 'Ask your pharmacist', detail: DISCLAIMER});
  if (unrecognised) {
    findings.push({
      id: 'med-unrecognised',
      level: 'info',
      title: `${unrecognised} of your medicines couldn't be checked`,
      detail: "They weren't recognised when you added them. Edit them in My Medicines.",
    });
  }
  const warnings = findings.filter(f => f.level === 'alert' || f.level === 'caution');
  return {
    ...base,
    summary: warnings.length
      ? warnings[0].title
      : "No warnings about your medicines found on this label. That isn't a guarantee: ask your pharmacist.",
    status: warnings.length ? 'documented' : 'reviewed_no_concern',
    level: warnings.length ? worstLevel(warnings.map(f => f.level)) : 'info',
    findings,
  };
}
