import {httpClient} from './http';
import {toGtin13} from '../utils/productRecord';

/**
 * FDA drug labels (openFDA, free public API). Used by the My Medicines
 * check (2.0 M19). Only a barcode/NDC is sent.
 * https://open.fda.gov/apis/drug/label/
 */
const LABEL_URL = 'https://api.fda.gov/drug/label.json';

export interface DrugLabel {
  setId: string;
  brandName: string;
  /** Active ingredient names (lowercase), from openFDA substance names. */
  substances: string[];
  activeIngredientText: string;
  /** Interaction-relevant label sections (Drug Facts / prescribing info). */
  sections: {doNotUse: string; askDoctorOrPharmacist: string; drugInteractions: string; warnings: string};
  effectiveDate: string | null;
  url: string;
}

/**
 * NDC candidates from a U.S. drug barcode. UPC-A codes starting with 3 carry
 * the 10-digit NDC (digits 2–11); its hyphenation (4-4-2, 5-3-2, 5-4-1)
 * isn't encoded, so all three are tried.
 */
export function ndcCandidates(barcode: string): string[] {
  const gtin = toGtin13(barcode);
  if (!gtin) {
    return [];
  }
  const upc = gtin.slice(1); // 12-digit UPC-A
  if (upc[0] !== '3') {
    return [];
  }
  const n = upc.slice(1, 11);
  return [
    `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8)}`,
    `${n.slice(0, 5)}-${n.slice(5, 8)}-${n.slice(8)}`,
    `${n.slice(0, 5)}-${n.slice(5, 9)}-${n.slice(9)}`,
  ];
}

const first = (v: unknown) => (Array.isArray(v) && v.length ? String(v[0]) : '');

export function parseLabel(r: any): DrugLabel {
  const o = r?.openfda ?? {};
  const setId = String(r?.set_id ?? '');
  const eff = String(r?.effective_time ?? '');
  return {
    setId,
    brandName: first(o.brand_name) || first(o.generic_name) || 'Medicine',
    substances: [...new Set<string>((o.substance_name ?? o.generic_name ?? []).map((s: string) => String(s).toLowerCase()))],
    activeIngredientText: first(r?.active_ingredient),
    sections: {
      doNotUse: first(r?.do_not_use),
      askDoctorOrPharmacist: [first(r?.ask_doctor_or_pharmacist), first(r?.ask_doctor)].filter(Boolean).join(' '),
      drugInteractions: first(r?.drug_interactions),
      warnings: first(r?.warnings),
    },
    effectiveDate: /^\d{8}$/.test(eff) ? `${eff.slice(0, 4)}-${eff.slice(4, 6)}-${eff.slice(6)}` : null,
    url: setId ? `https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${setId}` : 'https://dailymed.nlm.nih.gov/',
  };
}

/**
 * The FDA label for a scanned barcode, or null. openFDA's search matches
 * loosely (a made-up NDC returned an unrelated label in testing), so a
 * result is accepted ONLY if its own UPC or package NDC list contains
 * exactly what was scanned.
 */
export async function fetchLabelByBarcode(barcode: string): Promise<DrugLabel | null> {
  const gtin = toGtin13(barcode);
  if (!gtin) {
    return null;
  }
  const ndcs = ndcCandidates(barcode);
  const terms = [`openfda.upc:"${gtin}"`, ...ndcs.map(n => `openfda.package_ndc:"${n}"`)];
  let results: any[] = [];
  try {
    const res = await httpClient.get(LABEL_URL, {params: {search: terms.join(' '), limit: 5}, timeout: 15000});
    results = res.data?.results ?? [];
  } catch (err: any) {
    if (err?.response?.status === 404) {
      return null; // openFDA returns 404 for "no matches"
    }
    throw err;
  }
  const hit = results.find(r => {
    const o = r?.openfda ?? {};
    return (o.upc ?? []).includes(gtin) || (o.package_ndc ?? []).some((n: string) => ndcs.includes(n));
  });
  return hit ? parseLabel(hit) : null;
}
