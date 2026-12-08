// Step 4: load products.jsonl (+ AI results, with aiOverrides.js applied) into MongoDB. Final verdict = more cautious of rules vs. AI.
// Usage: node scripts/import-products.js [--limit 1000] [--dry-run] [--fresh]
//   --fresh  drop the products collection first (refuses if any product was corrected by a user).
// Documents are kept small for the 512 MB Atlas free tier: no parsed `ingredients` array (the API re-parses
// ingredientsText), and the `ai` sub-document is only stored when the AI changed the verdict.
import 'dotenv/config';
import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDB } from '../src/db.js';
import { Product } from '../src/models/index.js';
import { combineVerdicts } from '../src/services/aiClassifier.js';
import { applyOverrides } from '../src/services/aiOverrides.js';

const args = process.argv.slice(2);
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity;
const dryRun = args.includes('--dry-run');
const fresh = args.includes('--fresh');
const DIR = path.resolve('../data/batch');

const ai = new Map();
const resultsFile = path.join(DIR, 'ai-results.jsonl');
if (fs.existsSync(resultsFile)) {
  for (const l of fs.readFileSync(resultsFile, 'utf8').trim().split('\n').filter(Boolean)) { const r = JSON.parse(l); ai.set(r.id, r); }
}
console.log(`AI verdicts loaded: ${ai.size.toLocaleString()}`);

if (!dryRun) {
  await connectDB();
  if (fresh) {
    const userEdits = await Product.countDocuments({ statusSource: 'user' });
    if (userEdits) { console.error(`Refusing --fresh: ${userEdits} products have user corrections.`); process.exit(1); }
    await Product.collection.drop().catch((e) => { if (e.codeName !== 'NamespaceNotFound') throw e; });
    console.log('Dropped the products collection.');
  }
  await Product.syncIndexes();
}
const now = new Date();
const counts = { gluten: 0, possible_contamination: 0, unknown: 0, gluten_free: 0 };
let ops = [], n = 0, withAI = 0, aiChanged = 0;

const flush = async () => {
  if (!ops.length) return;
  if (!dryRun) await Product.bulkWrite(ops, { ordered: false });
  ops = [];
  process.stderr.write(`\r  ${n.toLocaleString()} products`);
};

const rl = readline.createInterface({ input: fs.createReadStream(path.join(DIR, 'products.jsonl')), crlfDelay: Infinity });
for await (const line of rl) {
  if (n >= limit) break;
  const p = JSON.parse(line);
  const a = p.ingredientId ? applyOverrides(ai.get(p.ingredientId), p.ingredientsText) : null;
  const final = combineVerdicts(p.glutenStatus, a?.verdict);
  const changed = Boolean(a) && final !== p.glutenStatus;
  if (a) { withAI++; if (changed) aiChanged++; }
  counts[final]++;
  const reasons = changed ? [a.reason, ...p.reasons.filter((r) => !/No gluten ingredients found/.test(r))] : p.reasons;
  const flagged = changed ? [...new Set([...a.flagged, ...p.flaggedIngredients])] : p.flaggedIngredients;
  ops.push({
    updateOne: {
      // Never overwrite a verdict a user corrected by hand.
      filter: { barcode: p.barcode, statusSource: { $ne: 'user' } },
      update: {
        $set: {
          name: p.name, brand: p.brand, category: p.category, ingredientsText: p.ingredientsText,
          glutenStatus: final, statusSource: changed ? 'ai' : 'rules', flaggedIngredients: flagged, reasons,
          dataSource: 'usda_bulk', lastChecked: now,
          ...(changed ? { ai: { verdict: a.verdict, reason: a.reason, ...(a.override ? { override: a.override } : {}) } } : {}),
        },
        $unset: { ingredients: '', ingredientId: '', ...(changed ? {} : { ai: '' }) },
      },
      upsert: true,
    },
  });
  n++;
  if (ops.length >= 2000) await flush();
}
await flush();
console.log(`\n${dryRun ? '[dry run] would import' : 'Imported'} ${n.toLocaleString()} products; ${withAI.toLocaleString()} had an AI check, which changed ${aiChanged.toLocaleString()} verdicts.`);
console.log('Final verdicts:', counts);
if (!dryRun) await mongoose.disconnect();
