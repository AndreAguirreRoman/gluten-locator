import { Router } from 'express';
import { Sighting, Offering, Store } from '../models/index.js';
import { cleanString, readPoint } from '../lib/http.js';
import { nameFilters, mergeFinds } from '../services/finds.js';

const router = Router();
const STORE_FIELDS = { name: 1, address: 1, city: 1, location: 1 };

// GET /finds?q=cinnamon rolls&lat=&lng=&radiusKm=80
// Community reports of gluten-free food matching q: packaged products seen at stores + items stores make.
router.get('/', async (req, res) => {
  const q = cleanString(req.query.q, 80) ?? '';
  const filters = nameFilters(q);
  if (!filters.length) return res.json({ finds: [], q });
  const point = readPoint(req.query);
  const maxKm = Math.min(Number(req.query.radiusKm) || 80, 500);

  const [sightings, offeringDocs] = await Promise.all([
    Sighting.aggregate([
      { $sort: { seenAt: -1 } },
      { $group: { _id: { p: '$productId', s: '$storeId' }, lastSeen: { $first: '$seenAt' }, lastPrice: { $first: '$price' }, reports: { $sum: 1 } } },
      { $lookup: {
        from: 'products', localField: '_id.p', foreignField: '_id', as: 'product',
        pipeline: [
          { $match: { $and: [...filters, { glutenStatus: { $in: ['gluten_free', 'possible_contamination'] } }] } },
          { $project: { barcode: 1, name: 1, brand: 1, glutenStatus: 1 } },
        ],
      } },
      { $unwind: '$product' },
      { $lookup: { from: 'stores', localField: '_id.s', foreignField: '_id', as: 'store', pipeline: [{ $project: STORE_FIELDS }] } },
      { $unwind: '$store' },
      { $limit: 200 },
    ]),
    Offering.find({ $and: filters }).limit(200).lean(),
  ]);

  const stores = await Store.find({ _id: { $in: [...new Set(offeringDocs.map((o) => String(o.storeId)))] } }, STORE_FIELDS).lean();
  const byId = new Map(stores.map((s) => [String(s._id), s]));
  const offerings = offeringDocs.map((o) => ({ ...o, store: byId.get(String(o.storeId)) }));

  res.json({ q, finds: mergeFinds({ sightings, offerings, point, maxKm }) });
});

export default router;
