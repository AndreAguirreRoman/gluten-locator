import { Router } from 'express';
import { Offering, Store } from '../models/index.js';
import { CLAIMS, CONCERNS } from '../models/Offering.js';
import { requireAuth, optionalAuth } from '../lib/auth.js';
import { httpError, toObjectId, cleanString } from '../lib/http.js';
import { toOfferingResponse } from '../services/offeringTrust.js';

const router = Router();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /offerings?storeId=  → items reported at a store, most trusted first
router.get('/', optionalAuth, async (req, res) => {
  const storeId = toObjectId(req.query.storeId, 'store id');
  const items = await Offering.find({ storeId }).lean();
  const offerings = items.map((o) => toOfferingResponse(o, req.user?.id)).sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));
  res.json({ offerings });
});

// POST /offerings { storeId, name, claim, sharedKitchen?, note? }
// Reporting an item that's already listed at that store counts as a confirmation instead of a duplicate.
router.post('/', requireAuth, async (req, res) => {
  const storeId = toObjectId(req.body?.storeId, 'store id');
  const name = cleanString(req.body?.name, 100);
  const claim = req.body?.claim;
  const sharedKitchen = ['yes', 'no', 'unknown'].includes(req.body?.sharedKitchen) ? req.body.sharedKitchen : 'unknown';
  if (!name) throw httpError(400, 'What is the item called?');
  if (!CLAIMS.includes(claim)) throw httpError(400, 'Say how you know it is gluten-free');
  if (claim === 'certified') throw httpError(400, 'Only packaged products with a barcode can be certified. Pick how you know it is gluten-free (menu, staff, dedicated kitchen).');
  if (!(await Store.exists({ _id: storeId }))) throw httpError(404, 'Store not found');

  const existing = await Offering.findOne({ storeId, name: { $regex: `^${escape(name)}$`, $options: 'i' } });
  if (existing) {
    await confirm(existing, req.user.id);
    return res.json({ offering: toOfferingResponse(existing.toObject(), req.user.id), existing: true });
  }
  const offering = await Offering.create({ storeId, name, claim, sharedKitchen, note: cleanString(req.body?.note, 200), createdBy: req.user.id });
  res.status(201).json({ offering: toOfferingResponse(offering.toObject(), req.user.id) });
});

async function confirm(doc, userId) {
  if (String(doc.createdBy) === String(userId)) return; // reporter already counts
  doc.confirmations = doc.confirmations.filter((c) => String(c.userId) !== String(userId));
  doc.confirmations.push({ userId, at: new Date() });
  await doc.save();
}

// POST /offerings/:id/confirm  → "still gluten-free, I had it"
router.post('/:id/confirm', requireAuth, async (req, res) => {
  const doc = await Offering.findById(toObjectId(req.params.id, 'item id'));
  if (!doc) throw httpError(404, 'Item not found');
  await confirm(doc, req.user.id);
  res.json({ offering: toOfferingResponse(doc.toObject(), req.user.id) });
});

// POST /offerings/:id/concern { kind, note? }  → push back (shared fryer, reaction, no longer sold)
router.post('/:id/concern', requireAuth, async (req, res) => {
  const kind = req.body?.kind;
  if (!CONCERNS.includes(kind)) throw httpError(400, 'Pick what the problem is');
  const doc = await Offering.findById(toObjectId(req.params.id, 'item id'));
  if (!doc) throw httpError(404, 'Item not found');
  doc.concerns = doc.concerns.filter((c) => String(c.userId) !== req.user.id);
  doc.concerns.push({ userId: req.user.id, kind, note: cleanString(req.body?.note, 200), at: new Date() });
  await doc.save();
  res.json({ offering: toOfferingResponse(doc.toObject(), req.user.id) });
});

// DELETE /offerings/:id/concern  → take back your own concern (e.g. the bakery fixed it)
router.delete('/:id/concern', requireAuth, async (req, res) => {
  const doc = await Offering.findById(toObjectId(req.params.id, 'item id'));
  if (!doc) throw httpError(404, 'Item not found');
  doc.concerns = doc.concerns.filter((c) => String(c.userId) !== req.user.id);
  await doc.save();
  res.json({ offering: toOfferingResponse(doc.toObject(), req.user.id) });
});

// DELETE /offerings/:id  (only the person who reported it)
router.delete('/:id', requireAuth, async (req, res) => {
  const doc = await Offering.findById(toObjectId(req.params.id, 'item id'));
  if (!doc) throw httpError(404, 'Item not found');
  if (String(doc.createdBy) !== req.user.id) throw httpError(403, 'You can only remove items you reported');
  await doc.deleteOne();
  res.status(204).end();
});

export default router;
