import { Router } from 'express';
import { Product } from '../models/index.js';
import { lookupBarcode, normalizeBarcode } from '../services/productSources.js';
import { classifyIngredients } from '../services/glutenRules.js';

const router = Router();
const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000; // re-check products after 30 days

const toResponse = (p, cached) => ({
  barcode: p.barcode,
  name: p.name,
  brand: p.brand,
  glutenStatus: p.glutenStatus,
  statusSource: p.statusSource,
  flaggedIngredients: p.flaggedIngredients,
  reasons: p.reasons ?? [],
  aiReason: p.ai?.reason,
  category: p.category,
  ingredients: p.ingredients,
  allergenWarnings: p.allergenWarnings,
  imageUrl: p.imageUrl,
  dataSource: p.dataSource,
  lastChecked: p.lastChecked,
  cached,
  disclaimer: 'A helper, not medical advice. Always double-check the package.',
});

// GET /products/:barcode  → scan lookup
router.get('/:barcode', async (req, res, next) => {
  try {
    const raw = String(req.params.barcode).trim();
    if (!/^\d{8,14}$/.test(raw)) return res.status(400).json({ error: 'Barcode must be 8–14 digits' });
    const barcode = normalizeBarcode(raw);

    // 1. Cache: serve from MongoDB if we checked it recently.
    const existing = await Product.findOne({ barcode }).lean();
    const fresh = existing && Date.now() - new Date(existing.lastChecked).getTime() < STALE_AFTER_MS;
    if (fresh || existing?.statusSource === 'user') return res.json(toResponse(existing, true));

    // 2. Look it up (USDA → Open Food Facts). Use the raw code; sources expect the full UPC/EAN.
    const found = await lookupBarcode(raw.padStart(12, '0'));
    if (!found) {
      if (existing) return res.json(toResponse(existing, true)); // stale beats nothing
      return res.status(404).json({ barcode, found: false, glutenStatus: 'unknown', error: 'Product not found' });
    }

    // 3. Rules engine (the AI check gets added here later and can only make the verdict MORE cautious).
    const verdict = classifyIngredients(found);

    // 4. Save to cache.
    const saved = await Product.findOneAndUpdate(
      { barcode },
      {
        barcode,
        name: found.name,
        brand: found.brand,
        ingredientsText: found.ingredientsText,
        ingredients: verdict.ingredients,
        allergenWarnings: found.warnings,
        glutenStatus: verdict.glutenStatus,
        statusSource: 'rules',
        flaggedIngredients: verdict.flaggedIngredients,
        reasons: verdict.reasons,
        dataSource: found.dataSource,
        imageUrl: found.imageUrl,
        lastChecked: new Date(),
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();

    res.json(toResponse(saved, false));
  } catch (err) {
    next(err);
  }
});

export default router;
