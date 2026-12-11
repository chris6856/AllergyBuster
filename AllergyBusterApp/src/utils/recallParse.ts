/**
 * Turns FDA enforcement reports (openFDA food/drug recalls) into recalls
 * keyed by exact barcode (2.0 recalls). Precision matters more than recall
 * coverage: a false "this product is recalled" alarm is serious, so only
 * numbers with a valid barcode check digit, or NDC codes, are used.
 */

export type RecallSource = 'fda_food' | 'fda_drug';

export interface Recall {
  id: string; // FDA recall number, e.g. "F-0123-2026"
  source: RecallSource;
  gtins: string[]; // 13-digit
  product: string;
  firm: string;
  reason: string;
  classification: string; // "Class I" (most serious) / "Class II" / "Class III"
  status: string; // Ongoing / Completed / Terminated
  reportDate: string | null; // YYYY-MM-DD
}

/** FDA enforcement records have no per-recall page; this is FDA's recall search. */
export const FDA_RECALL_SEARCH_URL = 'https://www.accessdata.fda.gov/scripts/ires/index.cfm';

/** GS1 check digit for the body (all digits except the last). */
export function checkDigit(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    // Weights 3,1,3,… counted from the rightmost body digit.
    const w = (body.length - i) % 2 === 1 ? 3 : 1;
    sum += Number(body[i]) * w;
  }
  return String((10 - (sum % 10)) % 10);
}

const isValid = (code: string) => checkDigit(code.slice(0, -1)) === code.slice(-1);

/** 11/12/13-digit candidates → 13-digit GTIN, or null if not a valid barcode. */
export function toValidGtin13(digits: string): string | null {
  if (digits.length === 11) {
    // UPC-A printed without its check digit.
    const upc = digits + checkDigit(digits);
    return `0${upc}`;
  }
  if (digits.length === 12) {
    return isValid(digits) ? `0${digits}` : null;
  }
  if (digits.length === 13) {
    return isValid(digits) ? digits : null;
  }
  return null;
}

/** NDC "12345-678-90" (any 4-4-2 / 5-3-2 / 5-4-1 form) → the drug's UPC as GTIN-13. */
export function ndcToGtin13(ndc: string): string | null {
  const m = /^(\d{4,5})-(\d{3,4})-(\d{1,2})$/.exec(ndc.trim());
  if (!m) {
    return null;
  }
  const digits = m[1] + m[2] + m[3];
  if (digits.length !== 10) {
    return null;
  }
  const body = `3${digits}`;
  return `0${body}${checkDigit(body)}`;
}

/** How far after a "UPC"/"GTIN"/"barcode" label a number still counts. */
const LABEL_REACH = 160;
const BARCODE_LABEL = /\b(upc|gtin|ean|barcode|bar code)s?\b/gi;

/**
 * Barcodes in recall text. Lot numbers, dates and product codes share the
 * same text, so a number is only read as a barcode when it follows a
 * "UPC"/"GTIN"/"barcode" label (within LABEL_REACH characters, so lists like
 * "UPC 0 12345 67890 5, 0 12345 67891 2" work), isn't glued to letters,
 * and has a valid check digit. NDC codes ("NDC 0031-8760-12") are read too.
 * No lookbehind regex (Hermes); boundaries are checked by hand.
 */
export function extractGtins(text: string): string[] {
  const out = new Set<string>();
  const labels: number[] = [];
  for (const m of text.matchAll(BARCODE_LABEL)) {
    labels.push((m.index ?? 0) + m[0].length);
  }
  const runs = text.match(/\d[\d -]{9,18}\d/g) ?? [];
  let from = 0;
  for (const run of runs) {
    const at = text.indexOf(run, from);
    from = at + run.length;
    const before = text[at - 1] ?? '';
    const after = text[at + run.length] ?? '';
    if (/[0-9A-Za-z]/.test(before) || /[0-9A-Za-z]/.test(after)) {
      continue;
    }
    if (!labels.some(l => l <= at && at - l <= LABEL_REACH)) {
      continue;
    }
    if (/^\d{4,5}-\d{3,4}-\d{1,2}$/.test(run)) {
      continue; // NDC-shaped: handled below
    }
    const digits = run.replace(/\D/g, '');
    if (digits.length < 11 || digits.length > 13) {
      continue;
    }
    // An 11-digit run is a UPC-A missing its check digit only right after the label.
    if (digits.length === 11 && !labels.some(l => l <= at && at - l <= 4)) {
      continue;
    }
    const g = toValidGtin13(digits);
    if (g) {
      out.add(g);
    }
  }
  for (const m of text.matchAll(/NDC[#:.\s]*(\d{4,5}-\d{3,4}-\d{1,2})/gi)) {
    const g = ndcToGtin13(m[1]);
    if (g) {
      out.add(g);
    }
  }
  return [...out];
}

const clip = (s: unknown, n: number) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export function parseEnforcement(r: any, source: RecallSource): Recall | null {
  const id = String(r?.recall_number ?? '').trim();
  if (!id) {
    return null;
  }
  const gtins = extractGtins(`${r.product_description ?? ''} ${r.code_info ?? ''}`);
  if (gtins.length === 0) {
    return null; // can't be tied to an exact product
  }
  const d = String(r.report_date ?? '');
  return {
    id,
    source,
    gtins,
    product: clip(r.product_description, 240),
    firm: clip(r.recalling_firm, 100),
    reason: clip(r.reason_for_recall, 400),
    classification: clip(r.classification, 20),
    status: clip(r.status, 20),
    reportDate: /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : null,
  };
}
