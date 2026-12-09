import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapMeal, splitSteps } from '../src/services/mealdb.js';
import { checkRecipeGluten } from '../src/services/recipeMatch.js';

const meal = (over = {}) => ({
  idMeal: '52772', strMeal: 'Teriyaki Chicken Casserole', strCategory: 'Chicken', strArea: 'Japanese', strTags: 'Meat,Casserole',
  strInstructions: 'STEP 1\r\nPreheat oven to 350.\r\n\r\nSTEP 2\r\nMix everything and bake.',
  strMealThumb: 'https://www.themealdb.com/images/media/meals/x.jpg', strSource: '',
  strIngredient1: 'Chicken Thighs', strMeasure1: '2 lb', strIngredient2: 'Rice', strMeasure2: '2 cups', strIngredient3: '', strMeasure3: ' ',
  ...over,
});

test('maps a TheMealDB meal to a recipe', () => {
  const { data, glutenCheck } = mapMeal(meal());
  assert.equal(data.title, 'Teriyaki Chicken Casserole');
  assert.equal(data.source, 'themealdb');
  assert.equal(data.externalId, '52772');
  assert.deepEqual(data.ingredients.map((i) => i.item), ['chicken thigh', 'rice']);
  assert.deepEqual(data.steps, ['Preheat oven to 350.', 'Mix everything and bake.']);
  assert.ok(data.tags.includes('japanese') && data.tags.includes('casserole'));
  assert.equal(data.sourceUrl, 'https://www.themealdb.com/meal/52772');
  assert.equal(glutenCheck.status, 'gluten_free');
});

test('recipes with pasta, bread, soy sauce or beer are caught', () => {
  for (const [item, expected] of [['Spaghetti', 'gluten'], ['Puff Pastry', 'gluten'], ['Soy Sauce', 'gluten'], ['Plain Flour', 'gluten'], ['Beer', 'gluten'], ['Breadcrumbs', 'gluten'], ['Chicken Stock', 'possible_contamination'], ['Oats', 'possible_contamination']]) {
    assert.equal(mapMeal(meal({ strIngredient3: item, strMeasure3: '1 cup' })).glutenCheck.status, expected, item);
  }
});

test('gluten-free versions are not flagged', () => {
  for (const item of ['Rice Noodles', 'Corn Tortillas', 'Rice Flour', 'Tortilla Chips', 'Buckwheat', 'Gluten-free pasta']) {
    assert.equal(checkRecipeGluten([{ item: item.toLowerCase(), name: item }]).status, 'gluten_free', item);
  }
});

test('one-paragraph instructions are split into sentences', () => {
  assert.deepEqual(splitSteps('Boil the rice. Add the beans. Serve hot.'), ['Boil the rice.', 'Add the beans.', 'Serve hot.']);
});

test('meals without ingredients are skipped', () => {
  assert.equal(mapMeal(meal({ strIngredient1: '', strIngredient2: '' })), null);
});
