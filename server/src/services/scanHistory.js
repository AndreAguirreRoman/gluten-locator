import { Scan } from '../models/index.js';

export const HISTORY_LIMIT = 200;          // newest scans kept per user
export const REPEAT_WINDOW_MS = 10 * 60e3; // re-scanning the same item within 10 min updates the row instead of adding one

/** Records a scan for a logged-in user. Never throws: history must not break scanning. */
export async function recordScan(userId, product, now = new Date()) {
  if (!userId || !product?.barcode) return null;
  try {
    const fields = { productId: product._id, name: product.name, brand: product.brand, glutenStatus: product.glutenStatus ?? 'unknown', scannedAt: now };
    const recent = await Scan.findOneAndUpdate(
      { userId, barcode: product.barcode, scannedAt: { $gte: new Date(now - REPEAT_WINDOW_MS) } },
      { $set: fields },
      { new: true }
    );
    if (recent) return recent;
    const scan = await Scan.create({ userId, barcode: product.barcode, ...fields });
    // Trim old history once in a while (about 1 in 20 scans) so the check stays cheap.
    if (Math.random() < 0.05) await trimHistory(userId);
    return scan;
  } catch (err) {
    console.warn('[scans] could not record scan:', err.message);
    return null;
  }
}

export async function trimHistory(userId, keep = HISTORY_LIMIT) {
  const cutoff = await Scan.find({ userId }).sort({ scannedAt: -1 }).skip(keep).limit(1).select('scannedAt').lean();
  if (cutoff.length) await Scan.deleteMany({ userId, scannedAt: { $lte: cutoff[0].scannedAt } });
}
