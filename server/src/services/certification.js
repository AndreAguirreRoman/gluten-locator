// When a "certified gluten-free" badge (from a package photo) still counts.
//  - Expires 12 months after the photo: certifications lapse and products change.
//  - Expires as soon as the ingredient list differs from the one certified (reformulated product).
//  - Removed after REPORTS_TO_REMOVE people report it wrong (or right away if the person who added it does).
// An expired/removed badge isn't deleted from history; the product just shows "needs a new photo".
import { parseIngredients, ingredientKey } from './glutenRules.js';
import { ingredientHash } from './aiClassifier.js';

export const CERT_MAX_AGE_DAYS = 365;
export const REPORTS_TO_REMOVE = 2;

/** Fingerprint of the product's current ingredient list. */
export function ingredientFingerprint(product = {}) {
  const list = product.ingredients?.length ? product.ingredients : parseIngredients(product.ingredientsText ?? '');
  return list.length ? ingredientHash(ingredientKey(list)) : null;
}

/**
 * @returns {{ status: 'none'|'valid'|'expired'|'ingredients_changed'|'removed', mark?, verifiedAt?, expiresAt?, reports? }}
 */
export function certificationState(product = {}, now = new Date()) {
  const c = product.certification;
  if (!c?.mark || !c.verifiedAt) return { status: 'none' };
  const expiresAt = new Date(new Date(c.verifiedAt).getTime() + CERT_MAX_AGE_DAYS * 86400000);
  const base = { mark: c.mark, verifiedAt: c.verifiedAt, expiresAt, reports: c.reports?.length ?? 0 };
  if (c.removedAt) return { ...base, status: 'removed' };
  if (now > expiresAt) return { ...base, status: 'expired' };
  const current = ingredientFingerprint(product);
  if (c.ingredientFingerprint && current && current !== c.ingredientFingerprint) return { ...base, status: 'ingredients_changed' };
  return { ...base, status: 'valid' };
}

export const NEEDS_PHOTO_REASON = {
  expired: 'The certification photo is over a year old. Add a new photo to confirm it.',
  ingredients_changed: 'The ingredient list changed since it was certified. Add a new photo to confirm it.',
  removed: 'People reported this certification as wrong. Add a new photo if the package has the logo.',
};

/**
 * Applies one "this certification is wrong" report (mutates `cert`).
 * @returns {'already_reported'|'reported'|'removed'}
 */
export function applyReport(cert, userId, now = new Date()) {
  cert.reports ??= [];
  if (cert.reports.some((r) => String(r.userId) === String(userId))) return 'already_reported';
  cert.reports.push({ userId, at: now });
  const byVerifier = String(cert.verifiedBy) === String(userId);
  if (byVerifier || cert.reports.length >= REPORTS_TO_REMOVE) {
    cert.removedAt = now;
    return 'removed';
  }
  return 'reported';
}
