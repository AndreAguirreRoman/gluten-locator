import { Router } from 'express';
import { Scan } from '../models/index.js';
import { requireAuth } from '../lib/auth.js';
import { httpError, toObjectId } from '../lib/http.js';

const router = Router();
router.use(requireAuth);

// GET /scans?limit=50&before=<ISO date>  → my scan history, newest first.
// glutenStatus is the product's CURRENT verdict (it may have changed since); statusAtScan is what was shown then.
router.get('/', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const match = { userId: toObjectId(req.user.id) };
  if (req.query.before) {
    const d = new Date(String(req.query.before));
    if (Number.isNaN(d.getTime())) throw httpError(400, 'Invalid "before" date');
    match.scannedAt = { $lt: d };
  }
  const scans = await Scan.aggregate([
    { $match: match },
    { $sort: { scannedAt: -1 } },
    { $limit: limit },
    { $lookup: { from: 'products', localField: 'productId', foreignField: '_id', as: 'p', pipeline: [{ $project: { glutenStatus: 1, name: 1, brand: 1 } }] } },
    { $set: { p: { $first: '$p' } } },
    { $project: {
      barcode: 1, scannedAt: 1, statusAtScan: '$glutenStatus',
      glutenStatus: { $ifNull: ['$p.glutenStatus', '$glutenStatus'] },
      name: { $ifNull: ['$p.name', { $ifNull: ['$name', 'Unknown product'] }] },
      brand: { $ifNull: ['$p.brand', '$brand'] },
    } },
  ]);
  const total = await Scan.countDocuments({ userId: match.userId });
  res.json({ scans, total });
});

// DELETE /scans/:id → remove one entry
router.delete('/:id', async (req, res) => {
  const r = await Scan.deleteOne({ _id: toObjectId(req.params.id, 'scan id'), userId: toObjectId(req.user.id) });
  if (!r.deletedCount) throw httpError(404, 'Scan not found');
  res.status(204).end();
});

// DELETE /scans → clear my whole history
router.delete('/', async (req, res) => {
  const r = await Scan.deleteMany({ userId: toObjectId(req.user.id) });
  res.json({ deleted: r.deletedCount });
});

export default router;
