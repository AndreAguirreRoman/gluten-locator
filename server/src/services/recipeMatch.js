// "What can I make with what I have?" — ingredient normalization and the MongoDB aggregation that ranks recipes.
import { classifyIngredients } from './glutenRules.js';

// Always assumed to be in the kitchen, so they never count as "missing".
export const STAPLES = ['salt', 'pepper', 'black pepper', 'water', 'olive oil', 'vegetable oil', 'oil', 'cooking spray'];

const DROP_WORDS = /\b(organic|fresh|large|small|medium|chopped|diced|minced|sliced|ground|dried|frozen|canned|boneless|skinless|raw|cooked|whole|extra virgin|unsalted|salted|shredded|grated|plain)\b/g;
const KEEP_S = /(ss|us|is|ous|cs)$/; // hummus, grass, molasses, swiss… stay as-is

/** "Fresh Tomatoes" → "tomato", "Large eggs" → "egg", "Berries" → "berry". */
export function normalizeItem(raw = '') {
  let s = String(raw).toLowerCase().replace(/[^a-z\s'-]/g, ' ').replace(DROP_WORDS, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const words = s.split(' ');
  let last = words.pop();
  if (/ies$/.test(last) && last.length > 4) last = last.slice(0, -3) + 'y';
  else if (/(oes|ches|shes|xes)$/.test(last)) last = last.slice(0, -2);
  else if (/s$/.test(last) && !KEEP_S.test(last) && last.length > 3) last = last.slice(0, -1);
  return [...words, last].join(' ');
}

export function normalizeHave(list = []) {
  const arr = Array.isArray(list) ? list : String(list).split(',');
  return [...new Set(arr.map(normalizeItem).filter(Boolean))].slice(0, 100);
}

/**
 * Aggregation pipeline for POST /recipes/match.
 * strict:   every required (non-optional, non-staple) ingredient is in `have`.
 * flexible: at least one match; ranked by the share of required ingredients you have, then fewest missing.
 */
export function matchPipeline({ have, mode = 'flexible', limit = 30, staples = true }) {
  const haveSet = [...new Set([...have, ...(staples ? STAPLES : [])])];
  return [
    // Index-backed prefilter: the multikey index on ingredients.item makes this fast.
    { $match: { 'ingredients.item': { $in: have } } },
    {
      $addFields: {
        required: {
          $setDifference: [
            { $map: { input: { $filter: { input: '$ingredients', cond: { $ne: ['$$this.optional', true] } } }, in: '$$this.item' } },
            staples ? STAPLES : [],
          ],
        },
      },
    },
    {
      $addFields: {
        matched: { $setIntersection: ['$required', haveSet] },
        missing: { $setDifference: ['$required', haveSet] },
      },
    },
    {
      $addFields: {
        matchCount: { $size: '$matched' },
        requiredCount: { $size: '$required' },
        missingCount: { $size: '$missing' },
        score: { $cond: [{ $gt: [{ $size: '$required' }, 0] }, { $divide: [{ $size: '$matched' }, { $size: '$required' }] }, 1] },
      },
    },
    { $match: mode === 'strict' ? { missingCount: 0 } : { matchCount: { $gte: 1 } } },
    { $sort: { score: -1, missingCount: 1, prepMinutes: 1, title: 1 } },
    { $limit: limit },
    { $project: { title: 1, description: 1, prepMinutes: 1, tags: 1, source: 1, glutenCheck: 1, matched: 1, missing: 1, matchCount: 1, requiredCount: 1, score: 1 } },
  ];
}

/** Runs the gluten rules over a recipe's ingredient names, so a user-added recipe can't silently include wheat. */
// Recipes list whole foods ("spaghetti", "puff pastry"), not label ingredients ("wheat flour"),
// so they get a second list of foods that are normally made from wheat, barley or rye.
const RECIPE_GLUTEN = /\b(bread|breads|bun|buns|rolls?|baguette|brioche|ciabatta|croissants?|bagels?|muffins?|pita|naan|chapati|roti|tortillas?|wraps?|crackers?|biscuits?|digestives?|cookies?|cake|sponge|pastry|pastries|filo|phyllo|pie crust|pizza dough|dough|pasta|spaghetti|macaroni|penne|fusilli|rigatoni|farfalle|fettuccine|linguine|tagliatelle|lasagne|lasagna|ravioli|tortellini|orzo|noodles?|udon|ramen|soba|dumplings?|wontons?|gyoza|beer|ale|lager|stout|stock cubes?|bouillon cubes?|gravy granules|worcestershire|croutons|stuffing|cornflakes|weetabix|granola|muesli|semolina)\b/;
// Versions that are gluten-free by name.
const RECIPE_SAFE = /\b(gluten[- ]free|rice (noodles?|paper|wraps?|crackers?|cakes?|vermicelli)|corn tortillas?|tortilla chips?|cornbread|rice flour|glass noodles|bean thread|kelp noodles|zucchini noodles|courgetti|shirataki|tapioca|potato bread)\b/;
// Might be fine, might not: oats, generic stock/broth, curry pastes etc.
const RECIPE_POSSIBLE = /\b(oats?|oatmeal|porridge|stock|broth|curry paste|miso|hoisin|teriyaki|oyster sauce|fish sauce|bbq sauce|barbecue sauce|sausages?|meatballs?|chorizo|black pudding|marzipan)\b/;

export function checkRecipeGluten(ingredients = []) {
  const v = classifyIngredients({ ingredientsText: ingredients.flatMap((i) => [i.item, i.name]).filter(Boolean).join(', ') });
  const flagged = new Set(v.flaggedIngredients);
  let status = v.glutenStatus;
  const possible = [];
  for (const i of ingredients) {
    const text = `${i.item ?? ''} ${i.name ?? ''}`.toLowerCase();
    if (RECIPE_SAFE.test(text)) continue;
    if (RECIPE_GLUTEN.test(text)) { flagged.add(i.item); status = 'gluten'; }
    else if (RECIPE_POSSIBLE.test(text)) possible.push(i.item);
  }
  if (status !== 'gluten' && possible.length) {
    possible.forEach((p) => flagged.add(p));
    if (status === 'gluten_free' || status === 'unknown') status = 'possible_contamination';
  }
  return { status, flagged: [...flagged] };
}
