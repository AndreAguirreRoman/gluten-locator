// Step 1: rules engine over the USDA bulk file → products.jsonl + deduplicated AI queue (+ a test sample).
// No API calls. Usage: node scripts/batch-prepare.js ../data/FoodData_Central_branded_food_json_*.json [--sample 200]
import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import { classifyIngredients, findSuspects, ingredientKey, HIGH_RISK_CATEGORY } from '../src/services/glutenRules.js';
import { normalizeBarcode } from '../src/services/productSources.js';
import { ingredientHash } from '../src/services/aiClassifier.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const sampleSize = Number(args[args.indexOf('--sample') + 1]) || 200;
const onlyNew = args.includes('--only-new');                       // refresh: skip lists Haiku already checked
const queueName = args.includes('--queue') ? args[args.indexOf('--queue') + 1] : 'ai-queue.jsonl';
if (!file) { console.error('Usage: node scripts/batch-prepare.js <branded_food.json> [--sample 200]'); process.exit(1); }
const OUT = path.resolve(path.dirname(file), 'batch');
fs.mkdirSync(OUT, { recursive: true });

// Ingredient lists that already have an AI verdict (from earlier runs). Same list → same verdict, no new cost.
const known = new Set();
if (onlyNew && fs.existsSync(path.join(OUT, 'ai-results.jsonl'))) {
  for (const l of fs.readFileSync(path.join(OUT, 'ai-results.jsonl'), 'utf8').split('\n')) if (l.trim()) known.add(JSON.parse(l).id);
}
let skippedKnown = 0;

const parseDate = (s) => { const [m, d, y] = String(s ?? '').split('/'); return Number(y) * 10000 + Number(m) * 100 + Number(d) || 0; };
const byBarcode = new Map();
const rl = readline.createInterface({ input: fs.createReadStream(file, { highWaterMark: 1 << 20 }), crlfDelay: Infinity });
for await (let line of rl) {
  line = line.trim();
  if (!line.startsWith('{"')) continue;
  if (line.endsWith(',')) line = line.slice(0, -1);
  let o; try { o = JSON.parse(line); } catch { continue; }
  const barcode = o.gtinUpc && normalizeBarcode(o.gtinUpc);
  if (!barcode || barcode.length < 6) continue;
  const date = parseDate(o.publicationDate);
  const prev = byBarcode.get(barcode);
  if (prev && prev.date >= date) continue;
  byBarcode.set(barcode, { date, fdcId: o.fdcId, name: o.description, brand: o.brandName || o.brandOwner, category: o.brandedFoodCategory || '', ingredientsText: o.ingredients || '' });
}

const products = fs.createWriteStream(path.join(OUT, 'products.jsonl'));
const queue = new Map();     // id -> { id, ingredientsText, category, name, bucket, rulesStatus, count }
const controls = new Map();  // non-AI buckets, kept only for the test sample
for (const [barcode, p] of byBarcode) {
  const gfClaim = /gluten[- ]free/i.test(p.name);
  const v = classifyIngredients({ ingredientsText: p.ingredientsText, labeledGlutenFree: gfClaim });
  let bucket = v.glutenStatus;
  if (v.glutenStatus === 'gluten_free') {
    bucket = findSuspects(v.ingredients).length ? 'gf_suspect' : HIGH_RISK_CATEGORY.test(p.category) ? 'gf_risky_category' : 'gf_simple';
  }
  const id = v.ingredients.length ? ingredientHash(ingredientKey(v.ingredients)) : null;
  const needsAI = bucket === 'gf_suspect' || bucket === 'gf_risky_category';
  const toAI = needsAI && !(id && known.has(id));
  if (needsAI && !toAI) skippedKnown++;
  if (id) {
    const target = toAI ? queue : controls;
    const q = target.get(id);
    if (q) q.count++;
    else target.set(id, { id, ingredientsText: p.ingredientsText, category: p.category, name: p.name, bucket, rulesStatus: v.glutenStatus, rulesFlagged: v.flaggedIngredients, count: 1 });
  }
  products.write(JSON.stringify({ barcode, fdcId: p.fdcId, name: p.name, brand: p.brand, category: p.category, ingredientsText: p.ingredientsText, ingredients: v.ingredients, glutenStatus: v.glutenStatus, flaggedIngredients: v.flaggedIngredients, reasons: v.reasons, ingredientId: id, aiQueued: needsAI }) + '\n');
}
await new Promise((r) => products.end(r));

const writeJsonl = (name, rows) => fs.writeFileSync(path.join(OUT, name), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
writeJsonl(queueName, [...queue.values()]);

// Stratified test sample: mostly AI-bound lists, plus controls from the other buckets.
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (rows, bucket, n) => shuffle(rows.filter((r) => r.bucket === bucket)).slice(0, n);
const q = [...queue.values()], c = [...controls.values()];
const sample = [
  ...pick(q, 'gf_suspect', Math.round(sampleSize * 0.5)),
  ...pick(q, 'gf_risky_category', Math.round(sampleSize * 0.2)),
  ...pick(c, 'gluten', Math.round(sampleSize * 0.15)),          // should come back "gluten"
  ...pick(c, 'gf_simple', Math.round(sampleSize * 0.1)),        // should come back "gluten_free"
  ...pick(c, 'possible_contamination', Math.round(sampleSize * 0.05)),
];
writeJsonl('ai-sample.jsonl', sample);

console.log(`Products:              ${byBarcode.size.toLocaleString()}  → batch/products.jsonl`);
console.log(`AI queue (unique):     ${queue.size.toLocaleString()}  → batch/${queueName}${onlyNew ? `  (${skippedKnown.toLocaleString()} products reuse an earlier AI verdict)` : ''}`);
console.log(`Test sample:           ${sample.length}  → batch/ai-sample.jsonl`);
