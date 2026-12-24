import {ProductRecord, SOURCE_LABELS} from '../types/product';
import {Finding, InsightSection} from './types';

/**
 * GMO / bioengineered ingredients (2.0). Facts and sources only: what the
 * label claims, the U.S. "bioengineered" disclosure, and ingredients from
 * crops on USDA's List of Bioengineered Foods. It makes no safety claims and
 * never says a product IS genetically modified unless the label does.
 */

const USDA_BE = {
  name: 'USDA National Bioengineered Food Disclosure Standard',
  url: 'https://www.ams.usda.gov/rules-regulations/be',
};
const USDA_LIST = {
  name: 'USDA List of Bioengineered Foods',
  url: 'https://www.ams.usda.gov/rules-regulations/be/bioengineered-foods-list',
};

/**
 * Ingredients made from the major crops on USDA's list, named so that the
 * source crop is clear from the label. Derivatives whose source can't be
 * told from the label (plain "sugar", dextrose, maltodextrin, "vegetable
 * oil") are deliberately not flagged.
 */
export const GM_CROP_INGREDIENTS: {crop: string; terms: string[]}[] = [
  {crop: 'corn', terms: ['corn', 'maize', 'cornstarch', 'cornmeal', 'high fructose corn syrup']},
  {crop: 'soy', terms: ['soy', 'soya', 'soybean', 'soybeans', 'soy lecithin', 'soy protein', 'soybean oil', 'tofu', 'edamame']},
  {crop: 'canola', terms: ['canola']},
  {crop: 'sugar beet', terms: ['beet sugar', 'sugar beet', 'sugarbeet']},
  {crop: 'cotton', terms: ['cottonseed', 'cottonseed oil']},
];

const DISCLOSURE = /bio[\s-]?engineered|genetically (engineered|modified)|\bgmos?\b/i;
// Text that negates a GMO mention ("non-GMO", "not genetically engineered", "no GMOs").
const NEGATED = /(non|not|no|free of|without)[\s-]+(bio[\s-]?engineered|genetically|gmos?\b)|gmo[\s-]*free/i;

function wordRe(term: string): RegExp {
  return new RegExp(`(^|[^a-z])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i');
}

/** Crops (from USDA's list) named in the ingredient text, in list order. */
export function gmCropsIn(ingredientsText: string): string[] {
  const text = ingredientsText.toLowerCase();
  return GM_CROP_INGREDIENTS.filter(c => c.terms.some(t => wordRe(t).test(text))).map(c => c.crop);
}

export function analyzeGmo(p: ProductRecord): InsightSection {
  const base = {id: 'gmo' as const, title: 'GMO / bioengineered'};
  const labels = new Set(p.labels.map(l => l.toLowerCase()));
  const text = p.ingredientsText;
  // Disclosures ("Contains a bioengineered food ingredient") and non-GMO
  // wording are often printed below the ingredient list, so the whole label
  // photo counts for those. GM-crop ingredients come from the list only.
  const claimText = [text, p.labelText].filter(Boolean).join('\n');
  const productSource = {name: p.ingredientsSource === 'label_photo' ? 'Your label photo' : SOURCE_LABELS[p.source]};

  const claimsNoGmo = labels.has('en:no-gmos') || labels.has('en:non-gmo-project') || labels.has('en:non-gmo-project-verified');
  const organic = labels.has('en:organic') || [...labels].some(l => l.endsWith('-organic'));
  const containsLabel = labels.has('en:contains-gmos') || [...labels].some(l => /bio[\s-]?engineered/.test(l));
  const textSaysNonGmo = !!claimText && NEGATED.test(claimText);
  const disclosed = !!claimText && DISCLOSURE.test(claimText) && !textSaysNonGmo;

  const findings: Finding[] = [];
  if (containsLabel || disclosed) {
    findings.push({
      id: 'gmo-disclosed',
      level: 'caution',
      title: 'Label discloses bioengineered (GMO) ingredients',
      detail: containsLabel
        ? 'The product information lists a "contains GMOs / bioengineered" label.'
        : 'The ingredient list includes a bioengineered or genetically engineered disclosure.',
      source: USDA_BE,
    });
  }
  if (claimsNoGmo) {
    findings.push({id: 'gmo-claim-none', level: 'ok', title: 'Label claims no GMOs', detail: 'For example Non-GMO Project Verified. This is the maker\'s claim, as recorded in the product database.', source: productSource});
  }
  if (textSaysNonGmo && !claimsNoGmo) {
    findings.push({id: 'gmo-claim-text', level: 'ok', title: 'Ingredient list says non-GMO', detail: "The maker's own wording on the ingredient list.", source: productSource});
  }
  if (organic) {
    findings.push({
      id: 'gmo-organic',
      level: 'ok',
      title: 'Labeled organic',
      detail: "Certified organic standards (USDA, EU) don't allow genetically engineered ingredients.",
      source: productSource,
    });
  }

  const crops = !text || claimsNoGmo || textSaysNonGmo || organic || containsLabel || disclosed ? [] : gmCropsIn(text);
  if (crops.length) {
    findings.push({
      id: 'gmo-possible',
      level: 'info',
      title: `May contain ingredients from GM crops: ${crops.join(', ')}`,
      detail:
        "These crops are on USDA's List of Bioengineered Foods, and much of the U.S. supply is genetically engineered. The label doesn't say either way. Highly refined ingredients (oils, sugars) may not need a disclosure.",
      source: USDA_LIST,
    });
  }

  if (!findings.length) {
    return {
      ...base,
      summary: text ? 'No GMO claim, disclosure or common GM-crop ingredients found' : 'No ingredient list or label claims to check.',
      status: text ? 'reviewed_no_concern' : 'insufficient_information',
      level: text ? 'ok' : 'info',
      findings,
    };
  }
  const top = findings[0];
  return {
    ...base,
    summary: findings.map(f => f.title).join(' · '),
    status: top.level === 'caution' ? 'documented' : top.level === 'info' ? 'insufficient_information' : 'reviewed_no_concern',
    level: top.level,
    findings,
  };
}
