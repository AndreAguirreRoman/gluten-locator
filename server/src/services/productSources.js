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
