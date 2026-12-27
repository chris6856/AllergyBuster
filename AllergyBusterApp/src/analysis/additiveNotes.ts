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
  'en:e171': 'Titanium dioxide: a white pigment that makes foods bright white or opaque, used in candy, frosting and coffee creamer.',
  'en:e924a': 'Potassium bromate: a flour improver that helps bread rise higher. Labels often say "bromated flour".',
  'en:e924': 'Potassium bromate: a flour improver that helps bread rise higher. Labels often say "bromated flour".',
  'en:e216': 'Propylparaben: a preservative that stops mold, used in some baked goods and tortillas.',
  'en:e927a': 'Azodicarbonamide: a flour bleaching agent and dough conditioner used in bread and buns.',
  'en:e928': 'Benzoyl peroxide: bleaches flour white, and the milk used for some cheeses.',
  'en:e121': 'Citrus Red 2: a synthetic dye used to color the skin of some oranges.',
  'en:e443': 'Brominated vegetable oil (BVO): kept citrus flavors mixed into some sodas.',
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
  'potassium bromate': 'en:e924a',
  'bromated': 'en:e924a',
  'propylparaben': 'en:e216',
  'propyl paraben': 'en:e216',
  'benzoyl peroxide': 'en:e928',
  'citrus red 2': 'en:e121',
  'citrus red no. 2': 'en:e121',
  'brominated vegetable oil': 'en:e443',
  'bvo': 'en:e443',
};

/**
 * "In everyday terms" (owner request 2026-12-24): what an additive is, or
 * where shoppers meet the same substance outside food, in plain words,
 * e.g. calcium sulfate is gypsum, the mineral in drywall. Facts only:
 * another use doesn't make an additive harmful, and the app says so once
 * per section (EVERYDAY_NOTE). Keys are Open Food Facts additive tags; a
 * sub-type such as en:e460ii falls back to en:e460.
 */
export const ADDITIVE_EVERYDAY: Record<string, string> = {
  // Minerals and anti-caking agents
  'en:e516': 'Calcium sulfate is gypsum, the same mineral used in drywall, plaster and blackboard chalk.',
  'en:e170': 'Calcium carbonate is chalk and limestone. It is also the active ingredient in many antacid tablets.',
  'en:e551': 'Silicon dioxide (silica) is the main mineral in sand and quartz. It is also in toothpaste and the "do not eat" silica gel packets.',
  'en:e558': 'Bentonite is a clay, the same kind used in clumping cat litter.',
  'en:e559': 'Aluminum silicate (kaolin) is the white clay used to make porcelain and paper coatings.',
  'en:e553b': 'Talc is the mineral used in talcum powder and baby powder.',
  'en:e172': 'Iron oxides are rust-colored minerals, also used as pigments in paint, bricks and makeup.',
  // Plant fibers and gums
  'en:e460': 'Cellulose is plant fiber, usually purified wood pulp, the same material paper is made from.',
  'en:e460i': 'Microcrystalline cellulose is purified wood pulp, also used as a filler in pill tablets.',
  'en:e466': 'Cellulose gum (CMC) is modified wood pulp, also used in toothpaste and laundry detergent.',
  'en:e407': 'Carrageenan comes from red seaweed. It also thickens toothpaste and air-freshener gels.',
  'en:e415': 'Xanthan gum is made by bacteria. It also thickens toothpaste and the drilling fluids used in oil wells.',
  'en:e412': 'Guar gum is ground guar beans. It is also used in paper making, cosmetics and fracking fluids.',
  'en:e414': 'Gum arabic is tree sap. It is the glue on envelopes and stamps and a binder in watercolor paint.',
  'en:e406': 'Agar comes from seaweed. Labs use it in petri dishes to grow bacteria.',
  // Waxes and coatings
  'en:e903': 'Carnauba wax comes from palm leaves. It is also in car wax, shoe polish and floor wax.',
  'en:e904': 'Shellac is a resin made by the lac insect, the same shellac sold as a wood finish.',
  'en:e901': 'Beeswax is also used in candles and furniture polish.',
  'en:e570': 'Stearic acid is a fatty acid also used in candles and soap.',
  'en:e900': 'Dimethylpolysiloxane is a silicone, the same family of material as silicone sealants. It is also used in cosmetics and anti-foam products.',
  // Colors
  'en:e120': 'Carmine is a red color made from crushed cochineal insects. It is also used in lipstick and blush.',
  'en:e171': 'Titanium dioxide is the white pigment in white paint, sunscreen and toothpaste.',
  'en:e129': 'Red 40 is a synthetic dye made from petroleum-based chemicals. It is also used in cosmetics and medicines.',
  'en:e102': 'Yellow 5 is a synthetic dye made from petroleum-based chemicals. It is also used in cosmetics and medicines.',
  'en:e110': 'Yellow 6 is a synthetic dye made from petroleum-based chemicals. It is also used in cosmetics and medicines.',
  'en:e133': 'Blue 1 is a synthetic dye made from petroleum-based chemicals. It is also used in cosmetics, mouthwash and medicines.',
  // Preservatives and antioxidants
  'en:e321': 'BHT is also added to rubber, plastics, petroleum products and cosmetics to stop them breaking down.',
  'en:e320': 'BHA is also added to cosmetics, rubber and petroleum products to stop them breaking down.',
  'en:e319': 'TBHQ is also used to stabilize varnishes, lacquers and biodiesel.',
  'en:e211': 'Sodium benzoate is also a preservative in shampoo, mouthwash and cosmetics.',
  'en:e202': 'Potassium sorbate is also a preservative in cosmetics and in wine making.',
  // Acids, bases and salts
  'en:e524': 'Sodium hydroxide is lye, the chemical in drain cleaner and soap making. In food it gives pretzels their brown, shiny crust.',
  'en:e509': 'Calcium chloride is also the salt used to melt ice on roads and driveways.',
  'en:e517': 'Ammonium sulfate is also a common lawn and garden fertilizer.',
  'en:e500': 'Sodium bicarbonate is baking soda, also used as a household cleaner and deodorizer.',
  'en:e330': 'Citric acid is also the active ingredient in many descalers and household cleaners.',
  'en:e338': 'Phosphoric acid is also used in rust removers.',
  'en:e339': 'One form, trisodium phosphate (TSP), is also sold as a heavy-duty cleaner for painting prep.',
  'en:e341': 'Calcium phosphate is also a polishing ingredient in toothpaste.',
  'en:e507': 'Hydrochloric acid is also sold as muriatic acid for cleaning pools and masonry.',
  'en:e513': 'Sulfuric acid is also the acid in car batteries and some drain cleaners.',
  // Other
  'en:e1520': 'Propylene glycol is also used in some antifreeze and de-icing fluids, e-cigarette liquids and cosmetics.',
  'en:e1521': 'Polyethylene glycol is also used in laxatives and cosmetics.',
  'en:e422': 'Glycerin is also used in soap, lotions and cough syrup.',
  'en:e420': 'Sorbitol is a sugar alcohol also used to sweeten toothpaste and mouthwash.',
  'en:e433': 'Polysorbate 80 is also used in cosmetics, lotions and some medicines and vaccines.',
  'en:e322': 'Lecithin is also used in paint, cosmetics and cooking sprays.',
  'en:e927a': 'Azodicarbonamide is also used to make foamed plastics, such as yoga mats and shoe soles.',
  'en:e928': 'Benzoyl peroxide bleaches flour. It is also the active ingredient in many acne treatments.',
  'en:e920': 'L-cysteine is often made from poultry feathers.',
  'en:e942': 'Nitrous oxide is the "laughing gas" used by dentists. In food it pushes whipped cream out of the can.',
  'en:e290': 'Carbon dioxide is the gas that makes soda fizzy; as a solid it is dry ice, and it is used in fire extinguishers.',
};

/** Shown once per additives section when any "everyday" line appears. */
export const EVERYDAY_NOTE =
  'Many additives are the same substance as, or related to, materials used outside food. Food-grade versions are purified to food standards and approved for use in food; another use on its own doesn\'t make an additive harmful.';

/** The everyday line for an additive tag, falling back from a sub-type (en:e460ii) to its base (en:e460). */
export function everydayFor(code: string): string | undefined {
  const c = code.toLowerCase();
  if (ADDITIVE_EVERYDAY[c]) {
    return ADDITIVE_EVERYDAY[c];
  }
  const base = /^(en:e\d+)[a-z]+$/.exec(c);
  return base ? ADDITIVE_EVERYDAY[base[1]] : undefined;
}

/**
 * Additives allowed in U.S. food but not in EU food (owner request
 * 2026-12-27). Only well-established cases; additives the EU allows with
 * conditions (BHA, BHT, Red 40, Red 3 in cocktail cherries) are not here.
 * Sources: EU Regulation (EC) 1333/2008 and its Union list of food
 * additives; FDA; California Food Safety Act (AB 418, from 2027-01-01).
 */
export const EU_NOT_ALLOWED: Record<string, string> = {
  'en:e171': 'Banned as a food additive in the EU since 2022, after EFSA could not rule out that it can damage DNA. Still allowed in the U.S.',
  'en:e924a': 'Not allowed in food in the EU. The FDA allows it in flour; California bans it in food sold there from January 1, 2027. IARC classifies it as possibly carcinogenic to humans (Group 2B).',
  'en:e924': 'Not allowed in food in the EU. The FDA allows it in flour; California bans it in food sold there from January 1, 2027. IARC classifies it as possibly carcinogenic to humans (Group 2B).',
  'en:e216': 'Removed from the EU list of approved food additives in 2006. Still allowed in the U.S.; California bans it in food sold there from January 1, 2027.',
  'en:e927a': 'Not allowed in food in the EU. The FDA allows it in flour as a bleaching agent and dough conditioner.',
  'en:e928': 'Not on the EU list of approved food additives. The FDA allows it to bleach flour and the milk used for some cheeses.',
  'en:e121': 'Not allowed in food in the EU. In the U.S. it is allowed only on the skins of some oranges.',
  'en:e443': 'Not allowed in food in the EU. The FDA also revoked its use in U.S. food in 2024, so it should no longer appear on new products.',
};

export const EU_SOURCE = {
  name: 'EU Regulation (EC) 1333/2008, Union list of food additives',
  url: 'https://food.ec.europa.eu/food-safety/food-improvement-agents/additives/database_en',
};
