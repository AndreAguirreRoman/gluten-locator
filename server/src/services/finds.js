// "Where can I get gluten-free <thing>?": searches what the community reported,
// both packaged products seen at stores (sightings) and items bakeries/restaurants make (offerings).
import { distanceKm } from '../lib/http.js';
import { offeringStatus } from './offeringTrust.js';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Words that describe every result, so they shouldn't have to appear in the name.
const IGNORE = new Set(['gf', 'gluten', 'free', 'glutenfree', 'gluten-free', 'the', 'a', 'an', 'of', 'and', 'with', 'near', 'me']);

/** "GF Cinnamon Rolls" → name filters requiring "cinnamon" and "roll" (any order, plurals ok). */
export function nameFilters(q = '') {
  const words = String(q).toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').split(/\s+/).filter((w) => w && !IGNORE.has(w));
  const stem = (w) => {
    if (w.length <= 3) return w;
    const s = w.replace(/ies$/, '').replace(/(es|s)$/, '');
    return s.length >= 3 ? s : w.replace(/s$/, ''); // "pies" → "pie", not "p"
  };
  const stems = [...new Set(words.map(stem))].slice(0, 6);
  return stems.map((stem) => ({ name: { $regex: `\\b${escape(stem)}`, $options: 'i' } }));
}

const STATUS_ORDER = { gluten_free: 0, customer_reported: 1, possible_contamination: 2, disputed: 3 };

/**
 * Merges sightings and offerings into one list, closest first (or most recent when we don't know where the user is).
 * @param {object[]} sightings  rows: { product, store, lastSeen, lastPrice, reports }
 * @param {object[]} offerings  Offering docs with `store` attached
 */
export function mergeFinds({ sightings = [], offerings = [], point = null, maxKm = 80 }) {
  const withDistance = (row) => (point && row.store?.location?.coordinates ? { ...row, distanceKm: +distanceKm(point, row.store.location.coordinates).toFixed(2) } : row);
  const finds = [
    ...sightings.map((s) => withDistance({
      kind: 'packaged',
      name: s.product.name,
      brand: s.product.brand,
      barcode: s.product.barcode,
      status: s.product.glutenStatus,
      store: s.store,
      lastSeen: s.lastSeen,
      lastPrice: s.lastPrice,
      reports: s.reports,
    })),
    ...offerings.map((o) => {
      const t = offeringStatus(o);
      return withDistance({
        kind: 'made_here',
        offeringId: o._id,
        name: o.name,
        status: t.status,
        claimText: t.claimText,
        warnings: t.warnings,
        confirmCount: t.confirmCount,
        store: o.store,
        lastSeen: t.lastConfirmed,
      });
    }),
  ].filter((f) => f.store && (!point || f.distanceKm == null || f.distanceKm <= maxKm));

  finds.sort((a, b) =>
    (point ? (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9) : 0)
    || (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)
    || new Date(b.lastSeen) - new Date(a.lastSeen));
  return finds.slice(0, 50);
}
