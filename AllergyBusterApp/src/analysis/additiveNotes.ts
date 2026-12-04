/**
 * Plain-language "what it is" notes for additives shoppers commonly ask
 * about (2.0, owner request 2026-12-03 after shredded cheese's powdered
 * cellulose). Facts only, kept short; regulatory facts name the regulator.
 * Keys are Open Food Facts additive tags.
 */
const SOUTHAMPTON =
  'In the EU, foods with this color must carry the warning "may have an adverse effect on activity and attention in children".';

export const ADDITIVE_NOTES: Record<string, string> = {
  // Cellulose family (anti-caking, fiber, thickeners)
  'en:e460': 'Plant fiber, usually purified from wood pulp. Used to add fiber or bulk and, in shredded and grated cheese, to keep pieces from clumping (anti-caking).',
  'en:e460i': 'Microcrystalline cellulose: plant fiber, usually from wood pulp, partly broken down. Used as a bulking agent, binder and anti-caking agent.',
  'en:e460ii': 'Plant fiber, usually purified from wood pulp. In shredded and grated cheese it keeps the pieces from clumping (anti-caking); it also adds fiber or bulk.',
  'en:e466': 'Cellulose gum: plant cellulose chemically modified to thicken and stabilize foods such as sauces, dressings and ice cream.',
  // Gums and thickeners
  'en:e407': 'Carrageenan: an extract of red seaweed that thickens and gels foods such as dairy desserts, plant milks and deli meats.',
  'en:e415': 'Xanthan gum: a thickener made by fermenting sugar with bacteria.',
  'en:e412': 'Guar gum: a thickener ground from guar beans.',
  'en:e410': 'Locust bean gum: a thickener from the seeds of the carob tree.',
  'en:e14xx': 'Modified starch: starch (often from corn, potato or tapioca) treated so it thickens and stays stable when heated or frozen.',
  // Emulsifiers
  'en:e322': 'Lecithin: an emulsifier that helps oil and water mix, usually from soy or sunflower (sometimes egg). Soy lecithin comes from soy.',
  'en:e322i': 'Lecithin: an emulsifier that helps oil and water mix, usually from soy or sunflower (sometimes egg). Soy lecithin comes from soy.',
  'en:e471': 'Mono- and diglycerides: emulsifiers made from vegetable or animal fats, used in bread, ice cream and spreads for texture and shelf life.',
  'en:e433': 'Polysorbate 80: a synthetic emulsifier used in ice cream, sauces and some supplements.',
  'en:e472e': 'DATEM: an emulsifier used in bread to strengthen the dough.',
  // Preservatives
  'en:e235': 'Natamycin: a mold inhibitor made by fermentation. Used on cheese surfaces and in shredded cheese.',
  'en:e202': 'Potassium sorbate: a preservative that stops mold and yeast growth.',
  'en:e211': 'Sodium benzoate: a preservative used in acidic foods and drinks such as sodas, pickles and dressings.',
  'en:e250': 'Sodium nitrite: cures and preserves processed meats such as bacon, ham and hot dogs, keeping them pink and preventing botulism.',
  'en:e251': 'Sodium nitrate: used to cure meats; it turns into nitrite during curing.',
  'en:e319': 'TBHQ: a synthetic antioxidant that keeps oils and fried snacks from going rancid.',
  'en:e320': 'BHA: a synthetic antioxidant that keeps fats from going rancid. California lists it under Proposition 65 as known to cause cancer.',
  'en:e321': 'BHT: a synthetic antioxidant that keeps fats from going rancid, used in cereals and snacks.',
  // Sweeteners
  'en:e951': 'Aspartame: an artificial sweetener about 200 times sweeter than sugar. It contains phenylalanine (labels warn people with PKU). In 2023 IARC classified it as possibly carcinogenic (Group 2B); JECFA kept its acceptable daily intake.',
  'en:e955': 'Sucralose: an artificial sweetener made from sugar, about 600 times sweeter.',
  'en:e950': 'Acesulfame potassium (Ace-K): an artificial sweetener about 200 times sweeter than sugar.',
  'en:e960': 'Steviol glycosides: sweeteners extracted from the leaves of the stevia plant.',
  'en:e960a': 'Steviol glycosides: sweeteners extracted from the leaves of the stevia plant.',
  // Flavor
  'en:e621': 'Monosodium glutamate (MSG): a savory flavor enhancer, made by fermentation.',
  // Colors
  'en:e129': `Allura Red (Red 40 in the U.S.): a synthetic red dye. ${SOUTHAMPTON}`,
  'en:e102': `Tartrazine (Yellow 5 in the U.S.): a synthetic yellow dye. ${SOUTHAMPTON}`,
  'en:e110': `Sunset Yellow (Yellow 6 in the U.S.): a synthetic orange-yellow dye. ${SOUTHAMPTON}`,
  'en:e104': `Quinoline Yellow: a synthetic yellow dye. ${SOUTHAMPTON}`,
  'en:e122': `Azorubine (carmoisine): a synthetic red dye. ${SOUTHAMPTON}`,
  'en:e124': `Ponceau 4R: a synthetic red dye. ${SOUTHAMPTON}`,
  'en:e133': 'Brilliant Blue (Blue 1 in the U.S.): a synthetic blue dye.',
  'en:e132': 'Indigotine (Blue 2 in the U.S.): a synthetic blue dye.',
  'en:e127': 'Erythrosine (Red 3 in the U.S.): a synthetic red dye. The FDA revoked its authorization in food in January 2025, with a deadline of January 2027 for manufacturers.',
  'en:e171': 'Titanium dioxide: a white pigment. No longer authorized as a food additive in the EU since 2022, after EFSA could not rule out genetic toxicity; still permitted in the U.S.',
  'en:e150d': 'Caramel color (sulfite ammonia caramel), common in colas. It can contain 4-MEI, which California lists under Proposition 65.',
  'en:e160b': 'Annatto: a natural orange-yellow color from the seeds of the achiote tree.',
  // Acids, minerals, other
  'en:e330': 'Citric acid: adds tartness and helps preserve; mostly made by fermentation.',
  'en:e300': 'Ascorbic acid: vitamin C, added to stop browning and as an antioxidant.',
  'en:e551': 'Silicon dioxide (silica): an anti-caking agent that keeps powders and spices free-flowing.',
  'en:e339': 'Sodium phosphates: used in processed cheese, meats and baked goods to control acidity, texture and moisture.',
  'en:e341': 'Calcium phosphates: used as leavening, anti-caking agents and calcium sources.',
  'en:e509': 'Calcium chloride: a firming agent used in cheese making and canned vegetables.',
  'en:e516': 'Calcium sulfate: a firming agent used to set tofu and condition dough.',
  'en:e422': 'Glycerol (glycerin): keeps foods moist and soft.',
};

/**
 * U.S. label wording that isn't an EU additive name, mapped to the additive
 * tag. Longest phrases are matched first, so "cellulose gum" is never read
 * as plain cellulose.
 */
export const US_ADDITIVE_ALIASES: Record<string, string> = {
  'red 40': 'en:e129',
  'red no. 40': 'en:e129',
  'red #40': 'en:e129',
  'red 3': 'en:e127',
  'red no. 3': 'en:e127',
  'yellow 5': 'en:e102',
  'yellow no. 5': 'en:e102',
  'yellow #5': 'en:e102',
  'yellow 6': 'en:e110',
  'yellow no. 6': 'en:e110',
  'yellow #6': 'en:e110',
  'blue 1': 'en:e133',
  'blue no. 1': 'en:e133',
  'blue 2': 'en:e132',
  'blue no. 2': 'en:e132',
  'green 3': 'en:e143',
  'cellulose gum': 'en:e466',
  'carboxymethylcellulose': 'en:e466',
  'carboxymethyl cellulose': 'en:e466',
  'microcrystalline cellulose': 'en:e460i',
  'cellulose gel': 'en:e460i',
  'mono and diglycerides of fatty acids': 'en:e471',
  'mono and diglycerides': 'en:e471',
  'mono- and diglycerides': 'en:e471',
  'monoglycerides': 'en:e471',
  'msg': 'en:e621',
  'acesulfame potassium': 'en:e950',
  'ace-k': 'en:e950',
  'bha': 'en:e320',
  'bht': 'en:e321',
  'tbhq': 'en:e319',
  'polysorbate 80': 'en:e433',
  'datem': 'en:e472e',
  'caramel color': 'en:e150',
  'caramel colour': 'en:e150',
  'modified food starch': 'en:e14xx',
  'modified corn starch': 'en:e14xx',
  'modified starch': 'en:e14xx',
  'soy lecithin': 'en:e322',
  'sunflower lecithin': 'en:e322',
  'calcium sulfate': 'en:e516',
  'glycerin': 'en:e422',
  'stevia extract': 'en:e960',
  'rebaudioside a': 'en:e960',
  'sodium bicarbonate': 'en:e500',
  'baking soda': 'en:e500',
};
