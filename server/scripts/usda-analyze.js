// Dry run over the USDA Branded Foods bulk JSON: no API calls, no database writes.
// Usage: node scripts/usda-analyze.js ../data/FoodData_Central_branded_food_json_*.json
import fs from 'node:fs';
import readline from 'node:readline';
import { classifyIngredients, findSuspects, ingredientKey, HIGH_RISK_CATEGORY } from '../src/services/glutenRules.js';
import { normalizeBarcode } from '../src/services/productSources.js';

const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/usda-analyze.js <branded_food.json>'); process.exit(1); }

// Pass 1: keep the newest record per barcode (USDA has several versions of many products).
const byBarcode = new Map();
let lines = 0, records = 0, noBarcode = 0, badJson = 0;
const t0 = Date.now();
const rl = readline.createInterface({ input: fs.createReadStream(file, { highWaterMark: 1 << 20 }), crlfDelay: Infinity });
const parseDate = (s) => { const [m, d, y] = String(s ?? '').split('/'); return Number(y) * 10000 + Number(m) * 100 + Number(d) || 0; };

for await (let line of rl) {
  lines++;
  line = line.trim();
  if (!line.startsWith('{"')) continue;
  if (line.endsWith(',')) line = line.slice(0, -1);
  let o;
  try { o = JSON.parse(line); } catch { badJson++; continue; }
  records++;
  const barcode = o.gtinUpc && normalizeBarcode(o.gtinUpc);
  if (!barcode || barcode.length < 6) { noBarcode++; continue; }
  const date = parseDate(o.publicationDate);
  const prev = byBarcode.get(barcode);
  if (prev && prev.date >= date) continue;
  byBarcode.set(barcode, {
    date, fdcId: o.fdcId, name: o.description, brand: o.brandName || o.brandOwner,
    category: o.brandedFoodCategory || '', ingredientsText: o.ingredients || '',
  });
  if (records % 100000 === 0) console.error(`  …${records.toLocaleString()} records read`);
}
console.error(`Read ${records.toLocaleString()} records in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

// Pass 2: classify each unique product.
const buckets = { gluten: 0, possible_contamination: 0, unknown: 0, gluten_free_simple: 0, gluten_free_suspect: 0, gluten_free_risky_category: 0 };
const suspectCounts = {}, categoryCounts = {}, aiKeys = new Map(), possibleKeys = new Set();
let ingredientChars = 0, compactBytes = 0, labeledGF = 0, labeledGFButGluten = 0;

for (const [barcode, p] of byBarcode) {
  const gfClaim = /gluten[- ]free/i.test(p.name);
  const v = classifyIngredients({ ingredientsText: p.ingredientsText, labeledGlutenFree: gfClaim });
  if (gfClaim) { labeledGF++; if (v.glutenStatus === 'gluten') labeledGFButGluten++; }
  let bucket = v.glutenStatus;
  if (v.glutenStatus === 'gluten_free') {
    const suspects = findSuspects(v.ingredients);
    if (suspects.length) { bucket = 'gluten_free_suspect'; suspects.forEach((s) => (suspectCounts[s] = (suspectCounts[s] ?? 0) + 1)); }
    else if (HIGH_RISK_CATEGORY.test(p.category)) bucket = 'gluten_free_risky_category';
    else bucket = 'gluten_free_simple';
    if (bucket !== 'gluten_free_simple') {
      categoryCounts[p.category] = (categoryCounts[p.category] ?? 0) + 1;
      const key = ingredientKey(v.ingredients);
      if (!aiKeys.has(key)) { aiKeys.set(key, p.ingredientsText.length); ingredientChars += p.ingredientsText.length; }
    }
  } else if (v.glutenStatus === 'possible_contamination') possibleKeys.add(ingredientKey(v.ingredients));
  buckets[bucket]++;
  // Size of the compact document we'd store in MongoDB (+ ~30% overhead for BSON field names and indexes)
  compactBytes += JSON.stringify({ barcode, name: p.name, brand: p.brand, category: p.category, ingredients: v.ingredients, glutenStatus: v.glutenStatus, flaggedIngredients: v.flaggedIngredients, reasons: v.reasons }).length;
}

const total = byBarcode.size;
const pct = (n) => `${((100 * n) / total).toFixed(1)}%`;
const fmt = (n) => n.toLocaleString();
const mb = (b) => `${(b / 1024 / 1024).toFixed(0)} MB`;

// Cost estimate: ~700-token cached system prompt, ingredient text ≈ chars/4 tokens, ~120 output tokens.
// Haiku 5.5 Batch API: $0.05/M input, $0.25/M output, cache hits ~0.1× input.
const est = (n, chars) => {
  const inTok = chars / 4 + n * 60;    // ingredients + per-request wrapper
  const cachedTok = n * 700;           // system prompt, mostly cache hits
  const outTok = n * 120;
  return (inTok * 0.05 + cachedTok * 0.005 + cachedTok * 0.05 * 0.1 + outTok * 0.25) / 1e6; // includes some cache misses
};

console.log(`
USDA Branded Foods: analysis
==============================
Records in file:            ${fmt(records)}   (${fmt(noBarcode)} without barcode, ${fmt(badJson)} unreadable)
Unique barcodes (newest):   ${fmt(total)}

Rules engine verdicts (per unique product)
  Gluten:                   ${fmt(buckets.gluten).padStart(9)}  ${pct(buckets.gluten)}
  Possible contamination:   ${fmt(buckets.possible_contamination).padStart(9)}  ${pct(buckets.possible_contamination)}
  Unknown (no ingredients): ${fmt(buckets.unknown).padStart(9)}  ${pct(buckets.unknown)}
  Gluten-free, simple:      ${fmt(buckets.gluten_free_simple).padStart(9)}  ${pct(buckets.gluten_free_simple)}
  Gluten-free + suspect:    ${fmt(buckets.gluten_free_suspect).padStart(9)}  ${pct(buckets.gluten_free_suspect)}   → AI
  Gluten-free, risky cat.:  ${fmt(buckets.gluten_free_risky_category).padStart(9)}  ${pct(buckets.gluten_free_risky_category)}   → AI

"Gluten-free" in the name:  ${fmt(labeledGF)}  of which the rules flag ${fmt(labeledGFButGluten)} as containing gluten

AI batch (after dedupe)
  Products going to AI:     ${fmt(buckets.gluten_free_suspect + buckets.gluten_free_risky_category)}
  Unique ingredient lists:  ${fmt(aiKeys.size)}   (${Math.ceil(aiKeys.size / 100000)} batch(es) of ≤100k)
  Estimated Haiku cost:     ~$${est(aiKeys.size, ingredientChars).toFixed(2)}
  (+ possible-contamination lists, if added later: ${fmt(possibleKeys.size)} unique, ~$${est(possibleKeys.size, possibleKeys.size * 350).toFixed(2)})

Top suspect words
${Object.entries(suspectCounts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `  ${k.padEnd(24)} ${fmt(n)}`).join('\n')}

Top categories going to AI
${Object.entries(categoryCounts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `  ${(k || '(none)').slice(0, 40).padEnd(42)} ${fmt(n)}`).join('\n')}

MongoDB storage estimate
  Compact docs, all products: ~${mb(compactBytes * 1.3)}   (Atlas M0 limit: 512 MB)
`);
