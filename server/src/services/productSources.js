// Look up a barcode in USDA FoodData Central, then Open Food Facts as a fallback.
// Each returns a normalized product or null when not found.

const USDA_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const OFF_URL = 'https://world.openfoodfacts.org/api/v2/product';
const USER_AGENT = 'GlutenFreeLocator/0.1 (BYU CS 452 student project)';

// UPC-A (12 digits) and EAN-13 (13 digits) are the same code with/without a leading 0.
export const normalizeBarcode = (code) => String(code).replace(/\D/g, '').replace(/^0+/, '');

async function getJSON(url, { timeoutMs = 8000, headers = {} } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  if (res.status === 404) return null;
  if (!res.ok) {
    const err = new Error(`${new URL(url).host} responded ${res.status}`);
    err.status = 502;
    throw err;
  }
  return res.json();
}

const titleCase = (s = '') => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export async function lookupUSDA(barcode, apiKey = process.env.USDA_API_KEY || 'DEMO_KEY') {
  const url = `${USDA_URL}?${new URLSearchParams({ query: barcode, dataType: 'Branded', pageSize: '10', api_key: apiKey })}`;
  const data = await getJSON(url);
  const target = normalizeBarcode(barcode);
  // The search is full-text, so keep only an exact UPC match; prefer the newest record.
  const matches = (data?.foods ?? [])
    .filter((f) => f.gtinUpc && normalizeBarcode(f.gtinUpc) === target)
    .sort((a, b) => String(b.publishedDate ?? '').localeCompare(String(a.publishedDate ?? '')));
  const food = matches[0];
  if (!food) return null;
  return {
    name: titleCase(food.description),
    brand: food.brandName || food.brandOwner || undefined,
    ingredientsText: food.ingredients || '',
    warnings: [],
    labeledGlutenFree: /gluten[- ]free/i.test(`${food.description} ${food.brandName ?? ''}`),
    imageUrl: undefined,
    dataSource: 'usda',
    sourceId: String(food.fdcId),
  };
}

export async function lookupOFF(barcode) {
  const fields = 'product_name,brands,ingredients_text_en,ingredients_text,allergens_tags,traces_tags,labels_tags,image_front_url';
  const data = await getJSON(`${OFF_URL}/${encodeURIComponent(barcode)}.json?fields=${fields}`);
  const p = data?.status === 1 ? data.product : null;
  if (!p || !p.product_name) return null;
  const tag = (t) => t.replace(/^\w\w:/, '').replace(/-/g, ' ');
  return {
    name: p.product_name,
    brand: p.brands?.split(',')[0]?.trim() || undefined,
    ingredientsText: p.ingredients_text_en || p.ingredients_text || '',
    // OFF lists traces separately; "allergens" overlaps with ingredients, "traces" means may-contain.
    warnings: (p.traces_tags ?? []).map((t) => `may contain ${tag(t)}`),
    labeledGlutenFree: (p.labels_tags ?? []).some((t) => /gluten-free|no-gluten/.test(t)),
    imageUrl: p.image_front_url || undefined,
    dataSource: 'off',
  };
}

/** Try USDA first, then Open Food Facts. A source being down doesn't stop the other. */
export async function lookupBarcode(barcode) {
  const errors = [];
  for (const source of [lookupUSDA, lookupOFF]) {
    try {
      const found = await source(barcode);
      if (found) return found;
    } catch (err) {
      errors.push(err);
      console.warn(`[lookup] ${source.name} failed for ${barcode}: ${err.message}`);
    }
  }
  if (errors.length === 2) {
    const err = new Error('Product databases are unreachable right now. Try again in a minute.');
    err.status = 503;
    throw err;
  }
  return null;
}

/**
 * Expands an 8-digit UPC-E barcode (small packages: soda cans, gum, candy) to its 12-digit UPC-A form,
 * which is how USDA stores it. Returns null if the code isn't a valid UPC-E.
 */
export function expandUpcE(code) {
  const s = String(code);
  if (!/^[01]\d{7}$/.test(s)) return null;
  const ns = s[0], d = s.slice(1, 7), check = s[7];
  const [d1, d2, d3, d4, d5, d6] = d;
  let body;
  if ('012'.includes(d6)) body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === '3') body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === '4') body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  const upcA = `${ns}${body}${check}`;
  return upcCheckDigit(upcA.slice(0, 11)) === check ? upcA : null;
}

export function upcCheckDigit(first11) {
  const digits = [...first11].map(Number);
  const sum = digits.reduce((acc, n, i) => acc + n * (i % 2 === 0 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}
