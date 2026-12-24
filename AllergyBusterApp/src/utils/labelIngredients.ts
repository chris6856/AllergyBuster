import {ProductRecord} from '../types/product';
import {extractAllergensFromOcr} from './ocrAllergenExtractor';
import {cleanIngredientsText} from './productRecord';

// Where an ingredient list ends on a typical label.
const STOP =
  /\b(contains\s*:|allergen(s|\s+information)?\s*:|may contain|distributed by|manufactured (by|for)|made (in|by)|nutrition facts|supplement facts|directions|warnings?\s*:|caution\s*:|questions\??|keep out of reach|storage|best (by|before)|net (wt|weight|contents)|www\.|\d{3}[-.\s]\d{3}[-.\s]\d{4})/i;

/**
 * Finds the ingredient list in OCR text from a label photo. Handles
 * "Ingredients:", cosmetic "Ingredients/Ingrédients:", and Drug Facts
 * "Active ingredient(s)" + "Inactive ingredients". Returns '' if no list
 * can be found (we never guess ingredients from other label text).
 */
export function extractIngredientList(ocrText: string): string {
  const text = ocrText.replace(/\r/g, '');
  const parts: string[] = [];

  const active = /active ingredients?\s*(\([^)]*\))?\s*:?\s*([\s\S]+?)(?=\binactive ingredients\b|\bpurposes?\b|\buses\b|\bwarnings?\b|$)/i.exec(text);
  const inactive = /inactive ingredients\s*:?\s*([\s\S]+)/i.exec(text);
  if (active || inactive) {
    if (active) {
      // Drug Facts lays active ingredients out as "Name dose .... Purpose":
      // drop the "Purpose" column header and each line's dot leader + purpose.
      const body = active[2]
        .replace(/^\s*purposes?\b\s*/i, '')
        .split('\n')
        .map(line => line.replace(/\s*\.{2,}.*$/, '').trim())
        .filter(Boolean)
        .join(', ');
      parts.push(cut(body));
    }
    if (inactive) {
      parts.push(cut(inactive[1]));
    }
  } else {
    const m = /\bingr[eé]dients?\b(?:\s*\/\s*ingr[eé]dients?)?\s*:?\s*([\s\S]+)/i.exec(text);
    if (m) {
      parts.push(cut(m[1]));
    }
  }
  return cleanIngredientsText(parts.filter(Boolean).join(', ').replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' '));
}

function cut(s: string): string {
  const stop = STOP.exec(s);
  const body = (stop ? s.slice(0, stop.index) : s).trim();
  // Labels rarely run longer than this; beyond it we've probably overrun.
  return body.slice(0, 1500).replace(/[\s,.;:]+$/, '');
}

/**
 * Adds what the user's label photo shows to a product found without an
 * ingredient list (2.0 M9). Allergens come from the 1.x OCR extractor
 * (which also reads "may contain" statements); the full OCR text is kept
 * for household label-warning checks.
 */
/**
 * A product record built from a label photo alone (no barcode), so the
 * Photo tab can run the label-only checks (lab-grown, GMO wording).
 */
export function recordFromLabelPhoto(ocrText: string): ProductRecord {
  const ingredientsText = extractIngredientList(ocrText);
  return {
    id: 'label-photo',
    name: '',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText,
    source: 'openfoodfacts',
    gtin: null,
    category: 'food',
    categoryTags: [],
    additives: [],
    labels: [],
    ingredientsAnalysis: [],
    novaGroup: null,
    packaging: [],
    nutrition: null,
    completeness: {hasIngredients: ingredientsText.length > 0, hasAllergenTags: false, hasNutrition: false, hasPackaging: false, sourceScore: null},
    sourceUpdatedAt: null,
    fetchedAt: new Date().toISOString(),
    ingredientsSource: 'label_photo',
    labelText: ocrText.trim(),
  };
}

export function mergeLabelIntoRecord(record: ProductRecord, ocrText: string): ProductRecord {
  const ingredientsText = extractIngredientList(ocrText);
  const ocr = extractAllergensFromOcr(ocrText);
  const unique = (xs: string[]) => [...new Set(xs)];
  return {
    ...record,
    ingredientsText: ingredientsText || record.ingredientsText,
    allergens: {
      declared: unique([...record.allergens.declared, ...ocr.detected]),
      traces: unique([...record.allergens.traces, ...ocr.traces]),
    },
    completeness: {
      ...record.completeness,
      hasIngredients: record.completeness.hasIngredients || ingredientsText.length > 0,
    },
    ingredientsSource: ingredientsText ? 'label_photo' : record.ingredientsSource,
    labelText: ocrText.trim(),
    fetchedAt: new Date().toISOString(),
  };
}
