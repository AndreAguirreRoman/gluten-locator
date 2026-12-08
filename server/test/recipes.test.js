import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeItem, normalizeHave, matchPipeline, checkRecipeGluten, STAPLES } from '../src/services/recipeMatch.js';
import { readRecipe } from '../src/routes/recipes.js';
import { SEED_RECIPES, seedToBody } from '../scripts/seed-recipes.js';

test('normalizeItem makes plain singular nouns', () => {
  assert.equal(normalizeItem('Fresh Tomatoes'), 'tomato');
  assert.equal(normalizeItem('Large eggs'), 'egg');
  assert.equal(normalizeItem('Berries'), 'berry');
  assert.equal(normalizeItem('cooked rice'), 'rice');
  assert.equal(normalizeItem('Black Beans'), 'black bean');
  assert.equal(normalizeItem('hummus'), 'hummus');
  assert.equal(normalizeItem('Swiss cheese'), 'swiss cheese');
  assert.equal(normalizeItem('peaches'), 'peach');
  assert.equal(normalizeItem('  '), '');
});

test('normalizeHave accepts an array or a comma string and de-duplicates', () => {
  assert.deepEqual(normalizeHave('eggs, Egg, rice'), ['egg', 'rice']);
  assert.deepEqual(normalizeHave(['Potatoes', '']), ['potato']);
});

test('readRecipe validates and normalizes', () => {
  const r = readRecipe({ title: ' Tacos ', tags: 'Dinner, quick', prepMinutes: '20', ingredients: [{ quantity: '8', item: 'Corn Tortillas' }, { item: '' }], steps: ['Cook', ''] });
  assert.equal(r.title, 'Tacos');
  assert.deepEqual(r.tags, ['dinner', 'quick']);
  assert.equal(r.prepMinutes, 20);
  assert.deepEqual(r.ingredients, [{ item: 'corn tortilla', quantity: '8', name: '8 Corn Tortillas', optional: false }]);
  assert.deepEqual(r.steps, ['Cook']);
  assert.throws(() => readRecipe({ ingredients: [{ item: 'rice' }] }), /Title/);
  assert.throws(() => readRecipe({ title: 'x', ingredients: [] }), /ingredient/);
});

test('user recipes with gluten are caught', () => {
  assert.equal(checkRecipeGluten([{ item: 'flour', name: '2 cups flour' }]).status, 'gluten');
  assert.equal(checkRecipeGluten([{ item: 'soy sauce' }]).status, 'gluten');
  assert.equal(checkRecipeGluten([{ item: 'spaghetti' }]).status, 'gluten');
  assert.notEqual(checkRecipeGluten([{ item: 'gluten-free flour' }, { item: 'tamari' }, { item: 'rice noodle' }]).status, 'gluten');
});

test('every seed recipe passes the gluten check and avoids oats', () => {
  for (const r of SEED_RECIPES) {
    const data = readRecipe(seedToBody(r));
    const g = checkRecipeGluten(data.ingredients);
    assert.notEqual(g.status, 'gluten', `${r.title}: ${g.flagged}`);
    assert.ok(!data.ingredients.some((i) => /\boats?\b/.test(i.item)), r.title);
    assert.ok(data.ingredients.every((i) => i.item && !/[()]/.test(i.item)), `${r.title} has a messy item`);
  }
});

test('match pipeline: strict requires nothing missing, staples are free', () => {
  const strict = matchPipeline({ have: ['rice'], mode: 'strict' });
  assert.deepEqual(strict[0], { $match: { 'ingredients.item': { $in: ['rice'] } } });
  assert.deepEqual(strict.find((s) => s.$match && 'missingCount' in s.$match).$match, { missingCount: 0 });
  const flex = matchPipeline({ have: ['rice'], mode: 'flexible' });
  assert.deepEqual(flex.find((s) => s.$match && 'matchCount' in s.$match).$match, { matchCount: { $gte: 1 } });
  assert.deepEqual(flex[1].$addFields.required.$setDifference[1], STAPLES);
  assert.ok(flex[2].$addFields.matched.$setIntersection[1].includes('salt'));
});

// Runs the same set logic as the pipeline in plain JS, to check the seed data makes sense end to end.
test('seed data: fried rice is a strict match for its own ingredients', () => {
  const fried = readRecipe(seedToBody(SEED_RECIPES.find((r) => r.title === 'Fried Rice with Egg')));
  const have = normalizeHave(['rice', 'eggs', 'peas', 'green onions', 'tamari']);
  const required = fried.ingredients.filter((i) => !i.optional).map((i) => i.item).filter((i) => !STAPLES.includes(i));
  assert.deepEqual(required.filter((i) => !have.includes(i)), []);
});
