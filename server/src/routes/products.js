import { Router } from 'express';
import { Product } from '../models/index.js';
import { lookupBarcode, normalizeBarcode, expandUpcE } from '../services/productSources.js';
import { classifyIngredients, parseIngredients, moreCautious } from '../services/glutenRules.js';
import { whereToBuy } from './sightings.js';
import { requireAuth, optionalAuth } from '../lib/auth.js';
import { recordScan } from '../services/scanHistory.js';
import { httpError } from '../lib/http.js';
import { readLabel, judgeLabel } from '../services/labelReader.js';
import { takeLabelQuota } from '../services/quota.js';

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
  ingredients: p.ingredients ?? parseIngredients(p.ingredientsText),
  allergenWarnings: p.allergenWarnings,
  imageUrl: p.imageUrl,
  dataSource: p.dataSource,
  glutenFreeClaim: p.glutenFreeClaim,
  lastChecked: p.lastChecked,
  cached,
  disclaimer: 'A helper, not medical advice. Always double-check the package.',
});

// POST /products/:barcode/label { imageBase64, mediaType? }  (logged in)
// For products we couldn't find (or found without ingredients): read a photo of the label and save a verdict.
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
router.post('/:barcode/label', requireAuth, async (req, res) => {
  const raw = String(req.params.barcode).trim();
  if (!/^\d{8,14}$/.test(raw)) throw httpError(400, 'Barcode must be 8–14 digits');
  const barcode = normalizeBarcode(raw);
  const image = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.replace(/^data:[^,]+,/, '') : '';
  const mediaType = MEDIA_TYPES.includes(req.body?.mediaType) ? req.body.mediaType : 'image/jpeg';
  if (image.length < 1000) throw httpError(400, 'Send a photo of the ingredient label');
  if (image.length > 7_000_000) throw httpError(413, 'Photo is too large. Try again with the label filling the frame.');

  const existing = await Product.findOne({ barcode }).lean();
  if (existing && existing.dataSource !== 'user' && existing.glutenStatus !== 'unknown') {
    throw httpError(409, 'This product already has an ingredient list.');
  }

  // Max LABEL_PHOTOS_PER_USER_PER_DAY photos each (default 20). A blurry photo still uses one, since the AI read it;
  // if the AI itself failed, the photo is given back.
  const quota = await takeLabelQuota(req.user.id);
  let label, verdict;
  try {
    label = await readLabel(image, mediaType);
    if (!label.readable) {
      throw httpError(422, "Couldn't read the whole ingredient list. Get closer, avoid glare, and fit the full list in the photo.", { details: { labelPhotosLeft: quota.left } });
    }
    verdict = await judgeLabel(label);
  } catch (err) {
    if (!err.status || err.status >= 500) await quota.refund();
    throw err;
  }
  const saved = await Product.findOneAndUpdate(
    { barcode },
    {
      barcode,
      name: label.productName || existing?.name || 'Product added from a label photo',
      brand: label.brand || existing?.brand,
      ingredientsText: label.ingredientsText,
      allergenWarnings: label.allergenStatements,
      ...verdict,
      glutenFreeClaim: label.glutenFreeClaim,
      dataSource: 'user',
      addedBy: req.user.id,
      lastChecked: new Date(),
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  res.status(201).json({ ...toResponse(saved, false), labelPhotosLeft: quota.left });
});

// GET /products/:barcode/stores  → where this product has been seen
router.get('/:barcode/stores', whereToBuy);

// GET /products/:barcode  → scan lookup
router.get('/:barcode', optionalAuth, async (req, res, next) => {
  try {
    const raw = String(req.params.barcode).trim();
    if (!/^\d{8,14}$/.test(raw)) return res.status(400).json({ error: 'Barcode must be 8–14 digits' });
    // Short UPC-E codes (soda cans, gum) are stored by USDA in their long UPC-A form.
    const upcA = raw.length === 8 ? expandUpcE(raw) : null;
    const full = upcA ?? raw;
    const barcode = normalizeBarcode(full);

    // 1. Cache: serve from MongoDB if we checked it recently.
    const existing = await Product.findOne({ barcode: { $in: [...new Set([barcode, normalizeBarcode(raw)])] } }).lean();
    const fresh = existing && Date.now() - new Date(existing.lastChecked).getTime() < STALE_AFTER_MS;
    if (fresh || existing?.statusSource === 'user') { recordScan(req.user?.id, existing); return res.json(toResponse(existing, true)); }

    // 2. Look it up (USDA → Open Food Facts). Use the raw code; sources expect the full UPC/EAN.
    const found = await lookupBarcode(full.padStart(12, '0'));
    if (!found) {
      if (existing) { recordScan(req.user?.id, existing); return res.json(toResponse(existing, true)); } // stale beats nothing
      recordScan(req.user?.id, { barcode, glutenStatus: 'unknown' });
      return res.status(404).json({ barcode, found: false, glutenStatus: 'unknown', error: 'Product not found' });
    }

    // 3. Rules engine (the AI check gets added here later and can only make the verdict MORE cautious).
    const verdict = classifyIngredients(found);
    // A stale product that had an AI check keeps it: the AI can only make the verdict more cautious.
    if (existing?.ai?.verdict) {
      const combined = moreCautious(verdict.glutenStatus, existing.ai.verdict);
      if (combined !== verdict.glutenStatus) { verdict.glutenStatus = combined; verdict.reasons.unshift(existing.ai.reason); }
    }

    // 4. Save to cache.
    const saved = await Product.findOneAndUpdate(
      { barcode },
      {
        barcode,
        name: found.name,
        brand: found.brand,
        ingredientsText: found.ingredientsText,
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

    recordScan(req.user?.id, saved);
    res.json(toResponse(saved, false));
  } catch (err) {
    next(err);
  }
});

export default router;
