import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyIngredients, parseIngredients, moreCautious } from '../src/services/glutenRules.js';

const status = (ingredientsText, extra = {}) => classifyIngredients({ ingredientsText, ...extra }).glutenStatus;

test('obvious gluten ingredients', () => {
  assert.equal(status('Enriched wheat flour, sugar, salt'), 'gluten');
  assert.equal(status('Water, barley malt extract, hops'), 'gluten');
  assert.equal(status('Rye flour, water, yeast'), 'gluten');
  assert.equal(status('Durum semolina'), 'gluten');
  assert.equal(status('Toasted oats, sugar, malt flavoring, salt'), 'gluten');
  assert.equal(status('Chicken, soy sauce (water, wheat, soybeans, salt), garlic'), 'gluten');
  assert.equal(status('Sugar, enriched flour (niacin, iron), butter'), 'gluten');
});

test('look-alike words are safe', () => {
  assert.equal(status('Buckwheat flour, water, salt'), 'gluten_free');
  assert.equal(status('Corn, maltodextrin, salt'), 'gluten_free');
  assert.equal(status('Sweetener (maltitol), cocoa butter'), 'gluten_free');
  assert.equal(status('Rice flour, tapioca starch, xanthan gum'), 'gluten_free');
  assert.equal(status('Chicken, tamari (gluten-free soy sauce), ginger'), 'gluten_free');
});

test('gluten-free claim does not override a gluten ingredient', () => {
  const v = classifyIngredients({ ingredientsText: 'Rice, barley malt, salt', labeledGlutenFree: true });
  assert.equal(v.glutenStatus, 'gluten');
  assert.ok(v.reasons.some((r) => /Package says gluten-free/.test(r)));
});

test('oats and may-contain warnings are possible contamination', () => {
  assert.equal(status('Whole grain oats, sugar, salt'), 'possible_contamination');
  assert.equal(status('Gluten-free whole grain oats, honey'), 'gluten_free');
  assert.equal(status('Peanuts, salt. May contain wheat.'), 'possible_contamination');
  assert.equal(status('Almonds, sea salt. Made in a facility that also processes wheat and milk.'), 'possible_contamination');
  assert.equal(status('Almonds, salt', { warnings: ['may contain gluten'] }), 'possible_contamination');
});

test('no ingredients is unknown, never gluten-free', () => {
  assert.equal(status(''), 'unknown');
  assert.equal(status(undefined), 'unknown');
});

test('flagged ingredients are reported', () => {
  const v = classifyIngredients({ ingredientsText: 'Rice, wheat starch, oats, salt' });
  assert.equal(v.glutenStatus, 'gluten');
  assert.deepEqual(v.flaggedIngredients, ['wheat starch', 'oats']);
});

test('parseIngredients splits nested lists', () => {
  assert.deepEqual(parseIngredients('Flour (wheat, niacin), Sugar, Contains 2% or less of: Salt, Yeast.'),
    ['flour', 'wheat', 'niacin', 'sugar', 'salt', 'yeast']);
});

test('moreCautious picks the stricter verdict', () => {
  assert.equal(moreCautious('gluten_free', 'possible_contamination'), 'possible_contamination');
  assert.equal(moreCautious('gluten', 'unknown'), 'gluten');
  assert.equal(moreCautious('unknown', 'gluten_free'), 'unknown');
});

test('extra caution: "gluten-free wheat starch" is still flagged', () => {
  assert.equal(status('Gluten-free wheat starch, sugar'), 'gluten');
});

test('a warning line alone is not treated as an ingredient list', () => {
  assert.equal(status('May contain wheat.'), 'unknown');
});

test('real-world false alarms from the USDA spot check', () => {
  for (const t of [
    'Rice, tamari soy sauce (water, soybeans, salt), sesame',
    'Rice noodles, wheat-free soy sauce, garlic',
    'Chicken, breaded with organic brown rice breadcrumbs',
    'Corn malt extract, sugar, eggs',
    'Hydrolyzed corn gluten, salt, spices',
    'Oats (non-wheat sourced), honey',
    'Gluten free matzo meal, eggs',
    'Flour from dried green bananas',
  ]) assert.notEqual(status(t), 'gluten', t);
});

test('flour blends go to the AI instead of auto-flagging', async () => {
  const { findSuspects } = await import('../src/services/glutenRules.js');
  const v = classifyIngredients({ ingredientsText: 'Flour blend (rice flour, tapioca starch), butter' });
  assert.notEqual(v.glutenStatus, 'gluten');
  assert.ok(findSuspects(v.ingredients).includes('flour blend'));
});

test('real gluten in a "gluten-free" product is still caught', () => {
  assert.equal(status('Wheat flour, sugar', { labeledGlutenFree: true }), 'gluten');
  assert.equal(status('Corn starch, malt, salt', { labeledGlutenFree: true }), 'gluten');
  assert.equal(status('Rice, organic wheat syrup, sesame'), 'gluten');
  assert.equal(status('Enriched flour (niacin, iron), sugar'), 'gluten');
});

test('pasta and noodles are wheat unless another base is named', () => {
  for (const t of ['Macaroni noodles, mayonnaise, celery', 'Cooked pasta, olive oil', 'Ramen, palm oil', 'Organic unbleached flour tortilla, beans', 'Penne, tomatoes'])
    assert.equal(status(t), 'gluten', t);
  for (const t of ['Rice noodles, soy', 'Chickpea pasta, olive oil', 'Brown rice macaroni, cheese', 'Konjac shirataki noodles, water',
    'Spaghetti squash, butter', 'Pasta sauce (tomatoes), basil', 'Pasta filata cheese, salt', 'Bean thread noodle, water',
    'Noodles (rice flour, water), salt', 'NOODLES: RICE FLOUR, WATER. SAUCE: TOMATO', 'Cassava and coconut flour tortilla'])
    assert.notEqual(status(t), 'gluten', t);
});

test('plain flour with extra descriptive words is wheat', () => {
  for (const t of ['Unbleached unbromated bread flour, water', 'Non-GMO unenriched flour*, salt', 'Unbleached & unbromated King Arthur flour', 'Unbleached non enriched cookie flour'])
    assert.equal(status(t), 'gluten', t);
  for (const t of ['Mustard flour, vinegar', 'Citrus flour, sugar', 'Soybean flour', 'Flaxseed flour'])
    assert.notEqual(status(t), 'gluten', t);
});

test('pasta false alarms from the USDA impact check', () => {
  for (const t of ['Pasteurized pepper pasta, salt', 'Pasta sauces, basil', 'Organic soybean spaghetti, water', 'Stir into cooked pasta or risotto'])
    assert.notEqual(status(t), 'gluten', t);
});
