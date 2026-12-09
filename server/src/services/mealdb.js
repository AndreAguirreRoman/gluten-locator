// Maps TheMealDB meals (https://www.themealdb.com, free test key "1" for educational use) to our Recipe shape.
import { readRecipe } from '../routes/recipes.js';
import { checkRecipeGluten } from './recipeMatch.js';

export const MEALDB_BASE = 'https://www.themealdb.com/api/json/v1/1';

/** Splits TheMealDB's one-block instructions into steps ("STEP 1", blank lines, or sentences for one-liners). */
export function splitSteps(text = '') {
  const lines = String(text)
    .split(/\r?\n+/)
    .map((l) => l.replace(/^\s*(step\s*\d+[:.)-]?|\d+[.)])\s*/i, '').trim())
    .filter((l) => l.length > 2 && !/^step\s*\d*$/i.test(l));
  return lines.length > 1 ? lines : String(text).split(/(?<=\.)\s+(?=[A-Z])/).map((s) => s.trim()).filter(Boolean);
}

/** One TheMealDB meal → { data, glutenCheck } ready to save, or null if it has no ingredients. */
export function mapMeal(m) {
  const ingredients = [];
  for (let n = 1; n <= 20; n++) {
    const item = (m[`strIngredient${n}`] ?? '').trim();
    if (!item) continue;
    const quantity = (m[`strMeasure${n}`] ?? '').trim();
    ingredients.push({ item, quantity, name: [quantity, item].filter(Boolean).join(' ') });
  }
  if (!ingredients.length) return null;
  const tags = [m.strCategory, m.strArea, ...(m.strTags ?? '').split(',')].map((t) => t?.trim()).filter(Boolean);
  const data = readRecipe({
    title: m.strMeal,
    description: [m.strArea && m.strArea !== 'Unknown' ? m.strArea : null, m.strCategory].filter(Boolean).join(' · '),
    ingredients,
    steps: splitSteps(m.strInstructions),
    tags,
  });
  return {
    data: { ...data, source: 'themealdb', externalId: String(m.idMeal), imageUrl: m.strMealThumb || undefined, sourceUrl: m.strSource || `https://www.themealdb.com/meal/${m.idMeal}` },
    glutenCheck: checkRecipeGluten(data.ingredients),
  };
}
