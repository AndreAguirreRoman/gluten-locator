// Daily limits for paid AI features (label photos). Counts live in MongoDB so they survive server restarts.
import { Usage } from '../models/index.js';
import { httpError } from '../lib/http.js';

export const LABEL_PER_USER = Number(process.env.LABEL_PHOTOS_PER_USER_PER_DAY) || 20;
export const LABEL_GLOBAL = Number(process.env.LABEL_PHOTOS_PER_DAY) || 500; // all users together (~$0.25/day max)

// Days roll over at midnight Mountain Time, so "tomorrow" means what she expects.
export const today = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'America/Denver' }); // YYYY-MM-DD

async function take(key, limit) {
  const doc = await Usage.findOneAndUpdate(
    { _id: key },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + 2 * 86400000) } },
    { upsert: true, new: true }
  );
  if (doc.count > limit) {
    await Usage.updateOne({ _id: key }, { $inc: { count: -1 } });
    return null;
  }
  return limit - doc.count;
}
const give = (key) => Usage.updateOne({ _id: key, count: { $gt: 0 } }, { $inc: { count: -1 } });

/**
 * Reserves one label photo for this user. Returns { left, refund }.
 * Call refund() if the AI call failed on our side, so the user isn't charged for it.
 */
export async function takeLabelQuota(userId) {
  const day = today();
  const userKey = `label:${day}:${userId}`;
  const globalKey = `label:${day}:all`;
  const left = await take(userKey, LABEL_PER_USER);
  if (left === null) throw httpError(429, `You've used all ${LABEL_PER_USER} label photos for today. Try again tomorrow.`);
  if ((await take(globalKey, LABEL_GLOBAL)) === null) {
    await give(userKey);
    throw httpError(429, 'Label reading is busy today. Try again tomorrow.');
  }
  return { left, refund: () => Promise.all([give(userKey), give(globalKey)]) };
}

export async function labelQuotaLeft(userId) {
  const doc = await Usage.findById(`label:${today()}:${userId}`).lean();
  return Math.max(0, LABEL_PER_USER - (doc?.count ?? 0));
}

// Google Places calls (autocomplete + details). Google's free tier is ~10,000/month per SKU,
// so a few hundred a day keeps the class version comfortably free.
export const PLACES_GLOBAL = Number(process.env.PLACES_CALLS_PER_DAY) || 300;

/** Reserves one Google Places call for today. Returns false when the daily cap is used up. */
export async function takePlacesQuota() {
  return (await take(`places:${today()}:all`, PLACES_GLOBAL)) !== null;
}
