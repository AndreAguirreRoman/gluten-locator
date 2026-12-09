import { Router } from 'express';
import { Store, Sighting } from '../models/index.js';
import { requireAuth } from '../lib/auth.js';
import { httpError, toObjectId, cleanString, readPoint } from '../lib/http.js';
import { autocomplete, placeDetails, placesEnabled } from '../services/places.js';
import { takePlacesQuota } from '../services/quota.js';

const router = Router();

const sightingCount = [
  { $lookup: { from: 'sightings', localField: '_id', foreignField: 'storeId', as: 's', pipeline: [{ $project: { _id: 1 } }] } },
  { $lookup: { from: 'offerings', localField: '_id', foreignField: 'storeId', as: 'o', pipeline: [{ $project: { _id: 1 } }] } },
  { $addFields: { sightingCount: { $size: '$s' }, offeringCount: { $size: '$o' } } },
  { $project: { s: 0, o: 0 } },
];

// GET /stores?lat=&lng=&radiusKm=25&q=  → nearest first when a location is sent, else alphabetical
router.get('/', async (req, res) => {
  const point = readPoint(req.query);
  const q = cleanString(req.query.q, 60);
  const nameFilter = q ? { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } } : {};
  const radiusKm = Math.min(Number(req.query.radiusKm) || 25, 200);
  const pipeline = point
    ? [
        { $geoNear: { near: { type: 'Point', coordinates: point }, distanceField: 'distanceM', maxDistance: radiusKm * 1000, query: nameFilter, spherical: true } },
        { $limit: 50 },
      ]
    : [{ $match: nameFilter }, { $sort: { name: 1 } }, { $limit: 50 }];
  const stores = await Store.aggregate([...pipeline, ...sightingCount]);
  res.json({ stores: stores.map(({ distanceM, ...s }) => ({ ...s, ...(distanceM !== undefined ? { distanceKm: +(distanceM / 1000).toFixed(2) } : {}) })) });
});

// GET /stores/search?q=&lat=&lng=&session=
// Stores already in our database that match (closest first), then Google suggestions.
router.get('/search', async (req, res) => {
  const q = cleanString(req.query.q, 80) ?? '';
  const point = readPoint(req.query);
  if (q.length < 2) return res.json({ local: [], google: [], googleEnabled: placesEnabled() });

  const nameFilter = { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } };
  const local = point
    ? await Store.aggregate([
        { $geoNear: { near: { type: 'Point', coordinates: point }, distanceField: 'distanceM', maxDistance: 50000, query: nameFilter, spherical: true } },
        { $limit: 5 },
      ]).then((rows) => rows.map(({ distanceM, ...s }) => ({ ...s, distanceKm: +(distanceM / 1000).toFixed(2) })))
    : await Store.find(nameFilter).sort({ name: 1 }).limit(5).lean();

  let google = [], googleError = null;
  if (placesEnabled()) {
    if (await takePlacesQuota()) {
      try {
        const [lng, lat] = point ?? [];
        google = await autocomplete(q, { lat, lng, sessionToken: cleanString(req.query.session, 64) });
        // Hide Google results that are already stores in our database.
        const known = new Set(local.map((s) => s.googlePlaceId).filter(Boolean));
        if (google.length) {
          const linked = await Store.find({ googlePlaceId: { $in: google.map((g) => g.placeId) } }, { googlePlaceId: 1 }).lean();
          linked.forEach((s) => known.add(s.googlePlaceId));
        }
        google = google.filter((g) => !known.has(g.placeId));
      } catch (e) {
        googleError = e.message;
      }
    } else {
      googleError = 'Store search has reached its daily limit. You can still add the store manually.';
    }
  }
  res.json({ local, google, googleEnabled: placesEnabled(), googleError });
});

// POST /stores/from-place { placeId, name, session }  (logged in)
// Creates the store from a Google result, or returns the existing one if someone already added it.
router.post('/from-place', requireAuth, async (req, res) => {
  const placeId = cleanString(req.body?.placeId, 300);
  const name = cleanString(req.body?.name, 100);
  if (!placeId || !name) throw httpError(400, 'placeId and name are required');
  const existing = await Store.findOne({ googlePlaceId: placeId });
  if (existing) return res.json({ store: existing, existing: true });
  if (!placesEnabled()) throw httpError(503, 'Store search is not configured on the server');
  if (!(await takePlacesQuota())) throw httpError(429, 'Store search has reached its daily limit. Add the store manually.');

  const place = await placeDetails(placeId, { sessionToken: cleanString(req.body.session, 64) });
  try {
    const store = await Store.create({
      name, address: place.address, city: place.city, googlePlaceId: place.placeId || placeId,
      location: { type: 'Point', coordinates: [place.lng, place.lat] }, createdBy: req.user.id,
    });
    res.status(201).json({ store });
  } catch (e) {
    if (e.code === 11000) return res.json({ store: await Store.findOne({ googlePlaceId: placeId }), existing: true }); // two people at once
    throw e;
  }
});

// POST /stores { name, address?, city?, lat, lng }  (logged in)
// If a store with the same name already exists within 150 m, that one is returned instead of a duplicate.
router.post('/', requireAuth, async (req, res) => {
  const name = cleanString(req.body?.name, 100);
  const point = readPoint(req.body);
  if (!name) throw httpError(400, 'Store name is required');
  if (!point) throw httpError(400, 'Store location (lat, lng) is required');
  const existing = await Store.findOne({
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    location: { $near: { $geometry: { type: 'Point', coordinates: point }, $maxDistance: 150 } },
  });
  if (existing) return res.json({ store: existing, existing: true });
  const store = await Store.create({
    name, address: cleanString(req.body.address, 200), city: cleanString(req.body.city, 80),
    location: { type: 'Point', coordinates: point }, createdBy: req.user.id,
  });
  res.status(201).json({ store });
});

// GET /stores/:id → store + the gluten-free finds reported there, newest first
router.get('/:id', async (req, res) => {
  const _id = toObjectId(req.params.id, 'store id');
  const store = await Store.findById(_id).lean();
  if (!store) throw httpError(404, 'Store not found');
  const sightings = await Sighting.aggregate([
    { $match: { storeId: _id } },
    { $sort: { seenAt: -1 } },
    { $group: { _id: '$productId', lastSeen: { $first: '$seenAt' }, lastPrice: { $first: '$price' }, note: { $first: '$note' }, reports: { $sum: 1 } } },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product', pipeline: [{ $project: { barcode: 1, name: 1, brand: 1, glutenStatus: 1 } }] } },
    { $unwind: '$product' },
    { $sort: { lastSeen: -1 } },
    { $limit: 100 },
    { $project: { _id: 0, product: 1, lastSeen: 1, lastPrice: 1, note: 1, reports: 1 } },
  ]);
  res.json({ store, sightings });
});

// POST /stores/:id/report  → "this store is wrong / spam"
router.post('/:id/report', requireAuth, async (req, res) => {
  const store = await Store.findByIdAndUpdate(toObjectId(req.params.id, 'store id'), { $inc: { reportCount: 1 } }, { new: true });
  if (!store) throw httpError(404, 'Store not found');
  res.json({ ok: true });
});

export default router;
