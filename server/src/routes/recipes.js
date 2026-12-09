import { Router } from 'express';
import { Recipe } from '../models/index.js';
import { requireAuth, optionalAuth } from '../lib/auth.js';
import { httpError, toObjectId, cleanString } from '../lib/http.js';
import { normalizeItem, normalizeHave, matchPipeline, checkRecipeGluten } from '../services/recipeMatch.js';

const router = Router();

/** Validates a recipe from the request body. Each ingredient needs an `item` ("rice"); `quantity` and `name` are optional. */
export function readRecipe(body = {}) {
  const title = cleanString(body.title, 120);
  if (!title) throw httpError(400, 'Title is required');
  const ingredients = (Array.isArray(body.ingredients) ? body.ingredients : [])
    .map((i) => {
      const item = normalizeItem(i?.item || i?.name);
      if (!item) return null;
      const quantity = cleanString(i.quantity, 40);
      return { item, quantity, name: cleanString(i.name, 120) || [quantity, cleanString(i.item, 80)].filter(Boolean).join(' '), optional: Boolean(i.optional) };
    })
    .filter(Boolean)
    .slice(0, 60);
  if (!ingredients.length) throw httpError(400, 'Add at least one ingredient');
  const steps = (Array.isArray(body.steps) ? body.steps : []).map((s) => cleanString(s, 1000)).filter(Boolean).slice(0, 40);
  const prepMinutes = Number.isFinite(Number(body.prepMinutes)) && body.prepMinutes !== '' ? Math.max(0, Math.round(Number(body.prepMinutes))) : undefined;
  const tags = (Array.isArray(body.tags) ? body.tags : String(body.tags ?? '').split(','))
    .map((t) => cleanString(t, 30)?.toLowerCase()).filter(Boolean).slice(0, 10);
  return { title, description: cleanString(body.description, 1000), ingredients, steps, prepMinutes, tags };
}

const isOwner = (recipe, req) => req.user && recipe.createdBy && String(recipe.createdBy) === req.user.id;

// GET /recipes?q=&tag=&mine=1&limit=  → browse / search
router.get('/', optionalAuth, async (req, res) => {
  const filter = {};
  const q = cleanString(req.query.q, 100);
  if (q) filter.$text = { $search: q };
  if (req.query.tag) filter.tags = String(req.query.tag).toLowerCase();
  if (req.query.mine) {
    if (!req.user) throw httpError(401, 'Please log in first.');
    filter.createdBy = toObjectId(req.user.id);
  }
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const recipes = await Recipe.find(filter, q ? { score: { $meta: 'textScore' } } : {})
    .sort(q ? { score: { $meta: 'textScore' } } : { source: 1, title: 1 })
    .limit(limit)
    .select('title description prepMinutes tags source glutenCheck createdBy imageUrl ingredients.item')
    .lean();
  res.json({ recipes });
});

// GET /recipes/ingredients → every ingredient item used, most common first (for the "what I have" picker)
router.get('/ingredients', async (req, res) => {
  const items = await Recipe.aggregate([
    { $unwind: '$ingredients' },
    { $group: { _id: '$ingredients.item', recipes: { $sum: 1 } } },
    { $sort: { recipes: -1, _id: 1 } },
    { $project: { _id: 0, item: '$_id', recipes: 1 } },
  ]);
  res.json({ items });
});

// POST /recipes/match { have: ["rice", "eggs"], mode: "strict" | "flexible" }
router.post('/match', async (req, res) => {
  const have = normalizeHave(req.body?.have);
  if (!have.length) throw httpError(400, 'Tell me at least one ingredient you have');
  const mode = req.body?.mode === 'strict' ? 'strict' : 'flexible';
  const recipes = await Recipe.aggregate(matchPipeline({ have, mode, staples: req.body?.staples !== false }));
  res.json({ mode, have, recipes });
});

// GET /recipes/:id
router.get('/:id', optionalAuth, async (req, res) => {
  const recipe = await Recipe.findById(toObjectId(req.params.id, 'recipe id')).populate('createdBy', 'name').lean();
  if (!recipe) throw httpError(404, 'Recipe not found');
  res.json({ recipe: { ...recipe, canEdit: Boolean(req.user && recipe.createdBy?._id && String(recipe.createdBy._id) === req.user.id) } });
});

// POST /recipes  (logged in)
router.post('/', requireAuth, async (req, res) => {
  const data = readRecipe(req.body);
  const glutenCheck = checkRecipeGluten(data.ingredients);
  if (glutenCheck.status === 'gluten') {
    throw httpError(422, `This recipe has ingredients that contain gluten: ${glutenCheck.flagged.join(', ')}. Use a gluten-free version (e.g. "gluten-free flour", "tamari").`, { flagged: glutenCheck.flagged });
  }
  const recipe = await Recipe.create({ ...data, glutenCheck, source: 'user', createdBy: req.user.id });
  res.status(201).json({ recipe });
});

// PUT /recipes/:id  (owner only)
router.put('/:id', requireAuth, async (req, res) => {
  const recipe = await Recipe.findById(toObjectId(req.params.id, 'recipe id'));
  if (!recipe) throw httpError(404, 'Recipe not found');
  if (!isOwner(recipe, req)) throw httpError(403, 'You can only edit your own recipes');
  const data = readRecipe(req.body);
  const glutenCheck = checkRecipeGluten(data.ingredients);
  if (glutenCheck.status === 'gluten') throw httpError(422, `This recipe has ingredients that contain gluten: ${glutenCheck.flagged.join(', ')}.`, { flagged: glutenCheck.flagged });
  recipe.set({ ...data, glutenCheck });
  await recipe.save();
  res.json({ recipe });
});

// DELETE /recipes/:id  (owner only)
router.delete('/:id', requireAuth, async (req, res) => {
  const recipe = await Recipe.findById(toObjectId(req.params.id, 'recipe id'));
  if (!recipe) throw httpError(404, 'Recipe not found');
  if (!isOwner(recipe, req)) throw httpError(403, 'You can only delete your own recipes');
  await recipe.deleteOne();
  res.status(204).end();
});

export default router;
