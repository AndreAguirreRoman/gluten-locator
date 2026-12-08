import { Router } from 'express';
import { Product, Store, Sighting } from '../models/index.js';
import { requireAuth } from '../lib/auth.js';
import { httpError, toObjectId, cleanString, readPoint, distanceKm } from '../lib/http.js';
import { normalizeBarcode } from '../services/productSources.js';

const router = Router();

// POST /sightings { barcode, storeId, price?, note? }  → "I saw this product at this store"
router.post('/', requireAuth, async (req, res) => {
  const barcode = normalizeBarcode(req.body?.barcode ?? '');
  if (!barcode) throw httpError(400, 'barcode is required');
  const storeId = toObjectId(req.body?.storeId, 'store id');
  const [product, store] = await Promise.all([Product.findOne({ barcode }).select('_id name'), Store.exists({ _id: storeId })]);
  if (!product) throw httpError(404, 'Scan the product first so we know what it is');
  if (!store) throw httpError(404, 'Store not found');
  const price = req.body?.price === '' || req.body?.price == null ? undefined : Number(req.body.price);
  if (price !== undefined && (!Number.isFinite(price) || price < 0 || price > 1000)) throw httpError(400, 'Price looks wrong');
  const sighting = await Sighting.create({
    productId: product._id, storeId, userId: req.user.id,
    price: price === undefined ? undefined : Math.round(price * 100) / 100,
    note: cleanString(req.body?.note, 200),
  });
  res.status(201).json({ sighting });
});

// DELETE /sightings/:id  (only the person who reported it)
router.delete('/:id', requireAuth, async (req, res) => {
  const s = await Sighting.findById(toObjectId(req.params.id, 'sighting id'));
  if (!s) throw httpError(404, 'Sighting not found');
  if (String(s.userId) !== req.user.id) throw httpError(403, 'You can only remove your own reports');
  await s.deleteOne();
  res.status(204).end();
});

/**
 * GET /products/:barcode/stores?lat=&lng=  → where this product has been seen.
 * One row per store (latest report), joined to the store with $lookup. Nearest first when a location is sent.
 */
export async function whereToBuy(req, res) {
  const barcode = normalizeBarcode(req.params.barcode);
  const product = await Product.findOne({ barcode }).select('_id').lean();
  if (!product) return res.json({ stores: [] });
  const rows = await Sighting.aggregate([
    { $match: { productId: product._id } },
    { $sort: { seenAt: -1 } },
    { $group: { _id: '$storeId', lastSeen: { $first: '$seenAt' }, lastPrice: { $first: '$price' }, note: { $first: '$note' }, reports: { $sum: 1 } } },
    { $lookup: { from: 'stores', localField: '_id', foreignField: '_id', as: 'store' } },
    { $unwind: '$store' },
    { $project: { _id: 0, store: { _id: 1, name: 1, address: 1, city: 1, location: 1 }, lastSeen: 1, lastPrice: 1, note: 1, reports: 1 } },
  ]);
  const point = readPoint(req.query);
  const stores = rows.map((r) => (point ? { ...r, distanceKm: +distanceKm(point, r.store.location.coordinates).toFixed(2) } : r));
  stores.sort(point ? (a, b) => a.distanceKm - b.distanceKm : (a, b) => b.lastSeen - a.lastSeen);
  res.json({ stores });
}

export default router;
