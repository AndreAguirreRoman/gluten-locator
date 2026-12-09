// Rules engine: decides a gluten verdict from an ingredient list.
// Safety rule: when in doubt, be MORE cautious. Never return gluten_free without ingredient data.

// Severity order, most cautious first.
export const SEVERITY = { gluten: 3, possible_contamination: 2, unknown: 1, gluten_free: 0 };
export const moreCautious = (a, b) => (SEVERITY[a] >= SEVERITY[b] ? a : b);

// Ingredients that contain gluten. Word boundaries keep "buckwheat", "maltodextrin", "maltose" safe.
const GLUTEN_PATTERNS = [
  /\bwheat\b/, /\bbarley\b/, /\brye\b/, /\bmalt(ed)?\b/, /\bspelt\b/, /\bkamut\b/, /\bfarro\b/,
  /\bdurum\b/, /\bsemolina\b/, /\btriticale\b/, /\beinkorn\b/, /\bemmer\b/, /\bbulgu?r\b/,
  /\bcouscous\b/, /\bseitan\b/, /\bgraham\b/, /\bfarina\b/, /\bbrewer'?s yeast\b/, /\bbread ?crumbs?\b/,
  /\bpanko\b/, /\borzo\b/, /\bmatzo/, /\bvital wheat gluten\b/, /\bgluten\b/,
  // Plain "flour" in the US means wheat flour unless another grain is named.
  /^((organic|enriched|bleached|unbleached|all[- ]purpose|white|cake|pastry|bread|self[- ]rising)\s+)*flour$/,
  /\bsoy sauce\b/, // usually brewed with wheat
];

// Words that cancel a match when they describe a gluten-free version.
// Order matters: compound "gluten-free X" phrases are removed before the bare word "gluten-free".
// Wheat/barley/rye are NOT here: "gluten-free wheat starch" still gets flagged (extra caution).
const SAFE_OVERRIDES = [
  /\bgluten[- ]free (soy sauce|flour( blend)?|bread ?crumbs?|panko|graham|couscous|orzo|matzo( meal)?)\b/,
  /\b(tamari|wheat[- ]free|gluten[- ]free)( \w+)* soy sauce\b/,              // tamari / wheat-free soy sauce
  /\b(corn|maize|rice|sorghum|millet|buckwheat)( \w+)? (malt|gluten|bread ?crumbs?|panko)\b/, // corn malt, corn gluten, rice breadcrumbs
  /\b(wheat|gluten)[- ]free\b/, /\bnon[- ]wheat\b/, /\bgluten substitute\b/,
  /\bbuckwheat\b/, /\btamari\b/, /\bmaltodextrin\b/, /\bmaltose\b/, /\bmaltitol\b/, /\bmaltol\b/,
];

// Not a gluten ingredient, but a real cross-contact risk.
const POSSIBLE_PATTERNS = [/\boats?\b/, /\boatmeal\b/, /\boat (fiber|bran)\b/];

// Warning text such as "may contain wheat" or "made in a facility that also processes wheat".
const WARNING_PATTERN = /(may contain|traces? of|shared (equipment|facility)|same (equipment|facility)|facility that (also )?(processes|handles|uses)|manufactured on|processed on|produced (on|in))[^.;]*\b(wheat|gluten|barley|rye|oats?)\b/;

export function parseIngredients(text = '') {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/\bcontains\s*(\d+(\.\d+)?\s*%\s*)?(or less|less than \d+%?)?\s*(of)?\s*:?/g, ',') // "contains 2% or less of:"
    .split(/[,;:()[\]]|\.\s|\.$/)
    .map((s) => s.replace(/\s+/g, ' ').replace(/^[\s.,;:*]+|[\s.,;:*]+$/g, '').replace(/^(and|or)\s+/, '').trim())
    .filter((s) => s.length > 1);
}

// Plain "flour" with any mix of descriptive words ("unbleached unbromated bread flour", "non-gmo unenriched flour*").
const FLOUR_MODIFIERS = /\b(organic|enriched|unenriched|non|enriched|bleached|unbleached|bromated|unbromated|bromated|all|purpose|white|cake|pastry|bread|cookie|self|rising|hi|high|protein|natural|gmo|whole|grain|wholegrain|king|arthur|and|plain|soft|hard|fine|fortified|containing|niacin|iron|made|from)\b/g;
const isPlainFlour = (item) => {
  const words = item.replace(/[^a-z]+/g, ' ').replace(FLOUR_MODIFIERS, ' ').trim().split(/\s+/);
  return words.length === 1 && words[0] === 'flour';
};

// Pasta and noodles are wheat unless the label names another base ("rice noodles", "chickpea pasta").
const PASTA_WORDS = /\b(macaroni|pasta|noodles?|spaghetti|linguine|fettuccine|penne|rotini|rigatoni|ziti|fusilli|farfalle|lasagna|ravioli|tortellini|gnocchi|vermicelli|ramen|udon|soba|lo mein|chow mein|flour tortillas?)\b/;
const NON_WHEAT_BASE = /\b(rice|corn|maize|chickpeas?|garbanzo|lentils?|beans?|peas?|edamame|quinoa|buckwheat|sorghum|millet|teff|amaranth|konjac|shirataki|kelp|zucchini|squash|cauliflower|hearts? of palm|palmini|potato|sweet potato|cassava|tapioca|yam|mung|glass|bean thread|cellophane|almond|coconut|soy|soybeans?|tofu|egg whites?|chicken|legumes?|gluten[- ]free|wheat[- ]free)\b/;
// "pasta sauce", "ramen seasoning", "pasta filata" (a cheese), "tomato pasta" (tomato paste), headers like "noodle ingredients".
const PASTA_NOT = /\b(sauces?|seasonings?|flavou?r(s|ed|ing)?|soup|broth|base|water|ingredients|filata|(tomato|pepper|chili|curry) pasta|spices?|stir|risotto)\b/;

// True when the label spells out what the item is made of: "noodles (rice flour, water)" or "NOODLES: rice, water".
// Then the sub-ingredients decide, not the word itself.
function isDescribed(item, rawLower) {
  const esc = item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(esc + '\\s*[([{:]').test(rawLower);
}

function isUnqualifiedPasta(item, rawLower) {
  return PASTA_WORDS.test(item) && !NON_WHEAT_BASE.test(item) && !PASTA_NOT.test(item) && !isDescribed(item, rawLower);
}

function matchesGluten(item, rawLower = '') {
  if (isPlainFlour(item) && !isDescribed(item, rawLower)) return true;
  if (isUnqualifiedPasta(item, rawLower)) return true;
  if (!GLUTEN_PATTERNS.some((re) => re.test(item))) return false;
  // "gluten-free oat flour" or "buckwheat flour": only safe if the gluten word itself is the safe one.
  const stripped = SAFE_OVERRIDES.reduce((s, re) => s.replace(new RegExp(re.source, 'g'), ' '), item);
  return GLUTEN_PATTERNS.some((re) => re.test(stripped));
}

/**
 * @param {object} p
 * @param {string} [p.ingredientsText]  raw ingredient text from the label
 * @param {string[]} [p.warnings]       allergen/trace warnings ("may contain wheat", "en:gluten")
 * @param {boolean} [p.labeledGlutenFree] package claims gluten-free (informational only)
 */
export function classifyIngredients({ ingredientsText = '', warnings = [], labeledGlutenFree = false } = {}) {
  const ingredients = parseIngredients(ingredientsText);
  const rawLower = (ingredientsText || '').toLowerCase();
  const flagged = new Set();
  const possible = new Set();
  const reasons = [];

  const isWarningLine = (item) => /^(may contain|made (in|on)|manufactured|processed|produced|packaged)\b/.test(item) || WARNING_PATTERN.test(item);

  for (const item of ingredients) {
    if (isWarningLine(item)) continue; // handled as a warning below, not an ingredient
    if (matchesGluten(item, rawLower)) flagged.add(item);
    else if (POSSIBLE_PATTERNS.some((re) => re.test(item)) && !/gluten[- ]free/.test(item)) possible.add(item);
  }

  const warningText = [ingredientsText, ...warnings].join(' . ').toLowerCase();
  const hasWarning = WARNING_PATTERN.test(warningText) || warnings.some((w) => /(gluten|wheat|barley|rye)/i.test(w));
  if (hasWarning) reasons.push('Label warns of possible cross-contact with gluten');

  let glutenStatus;
  if (flagged.size) {
    glutenStatus = 'gluten';
    reasons.unshift(`Contains: ${[...flagged].join(', ')}`);
    if (labeledGlutenFree) reasons.push('Package says gluten-free, but the ingredient list includes gluten sources');
  } else if (!ingredients.some((i) => !isWarningLine(i))) {
    glutenStatus = 'unknown';
    reasons.push('No ingredient list available');
  } else if (possible.size || hasWarning) {
    glutenStatus = 'possible_contamination';
    if (possible.size) reasons.unshift(`Often cross-contaminated: ${[...possible].join(', ')}`);
  } else {
    glutenStatus = 'gluten_free';
    reasons.push('No gluten ingredients found');
  }

  return {
    glutenStatus,
    ingredients,
    flaggedIngredients: [...flagged, ...possible],
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Hidden-gluten suspects: not gluten by themselves, but sometimes made from wheat/barley.
// A product the rules call gluten_free that contains one of these gets a second opinion from the AI.
export const SUSPECT_PATTERNS = {
  'natural flavor': /\bnatural (and artificial )?flavou?rs?\b|\bflavou?rings?\b/,
  'artificial flavor': /\bartificial flavou?rs?\b/,
  'smoke flavor': /\bsmoke flavou?r/,
  'modified food starch': /\bmodified (food )?starch\b(?!.*\b(corn|potato|tapioca|rice|pea))/,
  'food starch': /^((modified|organic|native)\s+)*(food\s+)?starch$|\bfood starch\b(?!.*\b(corn|potato|tapioca|rice|pea|arrowroot|cassava))/, // source not named
  dextrin: /\bdextrin\b/,
  'brown rice syrup': /\bbrown rice syrup\b/,
  'glucose syrup': /\bglucose syrup\b/,
  'yeast extract': /\b(yeast extract|autolyzed yeast)\b/,
  'hydrolyzed protein': /\bhydrolyzed (vegetable|plant|soy|corn)? ?protein\b/,
  'caramel color': /\bcaramel colou?r\b/,
  seasoning: /\bseasonings?\b|\bspice blend\b/,
  'broth/bouillon': /\b(broth|bouillon|stock)\b/,
  'crisp rice': /\b(crisp(ed|y)? rice|rice crisp(ie)?s)\b/,
  'breading/batter': /\b(breading|batter|breaded)\b/,
  surimi: /\b(surimi|imitation crab)\b/,
  'flour blend': /\bflour (blend|mix|base)\b|^flour from\b/,
};

// Food categories where hidden gluten is common.
export const HIGH_RISK_CATEGORY = /sauce|soup|season|spice|gravy|marinade|dressing|snack|chip|candy|confection|frozen|meal|entree|processed|deli|sausage|meat|broth|bouillon|bar\b|cereal/i;

export function findSuspects(ingredients = []) {
  const hits = new Set();
  for (const item of ingredients) {
    for (const [name, re] of Object.entries(SUSPECT_PATTERNS)) if (re.test(item)) hits.add(name);
  }
  return [...hits];
}

/** Normalized form of an ingredient list, used to deduplicate before sending to the AI. */
export const ingredientKey = (ingredients = []) => ingredients.join('|');
