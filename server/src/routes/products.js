import { Router } from 'express';
import { Product } from '../models/index.js';
import { lookupBarcode, normalizeBarcode, expandUpcE } from '../services/productSources.js';
import { classifyIngredients, parseIngredients, moreCautious } from '../services/glutenRules.js';
import { whereToBuy } from './sightings.js';
import { requireAuth, optionalAuth } from '../lib/auth.js';
import { recordScan } from '../services/scanHistory.js';
import { httpError } from '../lib/http.js';
import { readLabel, judgeLabel, readCertification } from '../services/labelReader.js';
import { takeLabelQuota } from '../services/quota.js';
import { certificationState, ingredientFingerprint, applyReport, NEEDS_PHOTO_REASON } from '../services/certification.js';

const router = Router();
const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000; // re-check products after 30 days

// Valid certification → badge. Expired / changed / reported → no badge, and the app asks for a new photo.
function certificationFields(p) {
  const c = certificationState(p);
  if (c.status === 'valid') return { certification: { mark: c.mark, verifiedAt: c.verifiedAt, expiresAt: c.expiresAt, reports: c.reports } };
  if (c.status === 'none') return { certification: null };
  return { certification: null, certificationNeedsPhoto: { mark: c.mark, reason: NEEDS_PHOTO_REASON[c.status] } };
}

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
  ...certificationFields(p),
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
      const why = label.problem ? ` (${label.problem.replace(/\.$/, '')})` : '';
      throw httpError(422, `Couldn't read the whole ingredient list${why}. Get closer, avoid glare, and fit the full list in the photo.`, { details: { labelPhotosLeft: quota.left } });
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
// POST /products/:barcode/certification { imageBase64, mediaType? }  (logged in)
// Only barcoded products can be certified, and only with a photo that shows a third-party certification mark.
// Certification is shown as a badge; it never overrides a gluten ingredient the rules or AI flagged.
router.post('/:barcode/certification', requireAuth, async (req, res) => {
  const raw = String(req.params.barcode).trim();
  if (!/^\d{8,14}$/.test(raw)) throw httpError(400, 'Barcode must be 8–14 digits');
  const barcode = normalizeBarcode(raw.length === 8 ? expandUpcE(raw) ?? raw : raw);
  const image = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.replace(/^data:[^,]+,/, '') : '';
  const mediaType = MEDIA_TYPES.includes(req.body?.mediaType) ? req.body.mediaType : 'image/jpeg';
  if (image.length < 1000) throw httpError(400, 'Send a photo of the certification logo');
  if (image.length > 7_000_000) throw httpError(413, 'Photo is too large. Try again a little closer.');

  const product = await Product.findOne({ barcode });
  if (!product) throw httpError(404, 'Scan the product first, then add the certification photo.');
  if (certificationState(product.toObject()).status === 'valid') return res.json({ ...toResponse(product.toObject(), true), alreadyCertified: true });

  const quota = await takeLabelQuota(req.user.id); // shares the daily label-photo allowance
  let cert;
  try {
    cert = await readCertification(image, mediaType);
  } catch (err) {
    if (!err.status || err.status >= 500) await quota.refund();
    throw err;
  }
  if (cert.barcodeDigits.length >= 8) {
    const seen = normalizeBarcode(cert.barcodeDigits.length === 8 ? expandUpcE(cert.barcodeDigits) ?? cert.barcodeDigits : cert.barcodeDigits);
    if (seen !== barcode) throw httpError(422, "The barcode in the photo doesn't match this product.", { details: { labelPhotosLeft: quota.left } });
  }
  if (!cert.certified) {
    const msg = cert.textClaimOnly
      ? 'The package says "gluten-free", but that\'s the maker\'s claim, not a certification logo. Nothing was changed.'
      : "We couldn't see a gluten-free certification logo. Get the logo clearly in the photo and try again.";
    throw httpError(422, msg, { details: { labelPhotosLeft: quota.left } });
  }
  product.certification = { mark: cert.mark || 'Certified gluten-free', verifiedAt: new Date(), verifiedBy: req.user.id, ingredientFingerprint: ingredientFingerprint(product.toObject()), reports: [] };
  product.glutenFreeClaim = 'certified';
  await product.save();
  res.status(201).json({ ...toResponse(product.toObject(), true), labelPhotosLeft: quota.left });
});

// POST /products/:barcode/certification/report  (logged in) → "this certification is wrong"
// Two reports remove the badge (one if it's the person who added it) until someone adds a new photo.
router.post('/:barcode/certification/report', requireAuth, async (req, res) => {
  const barcode = normalizeBarcode(String(req.params.barcode).trim());
  const product = await Product.findOne({ barcode });
  if (!product || certificationState(product.toObject()).status !== 'valid') throw httpError(404, 'This product has no certification to report.');
  const result = applyReport(product.certification, req.user.id);
  if (result !== 'already_reported') { product.markModified('certification'); await product.save(); }
  const message = { already_reported: 'You already reported this.', reported: 'Thanks. If one more person reports it, the badge is removed until someone adds a new photo.', removed: 'Removed. The badge stays off until someone adds a new photo of the logo.' }[result];
  res.json({ ...toResponse(product.toObject(), true), reportResult: result, message });
});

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
