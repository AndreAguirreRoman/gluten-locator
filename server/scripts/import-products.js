// Step 4: load products.jsonl (+ AI results) into MongoDB. Final verdict = more cautious of rules vs. AI.
// Usage: node scripts/import-products.js [--limit 1000] [--dry-run]
import 'dotenv/config';
import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDB } from '../src/db.js';
import { Product } from '../src/models/index.js';
import { combineVerdicts } from '../src/services/aiClassifier.js';

const args = process.argv.slice(2);
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity;
const dryRun = args.includes('--dry-run');
const DIR = path.resolve('../data/batch');

const ai = new Map();
const resultsFile = path.join(DIR, 'ai-results.jsonl');
if (fs.existsSync(resultsFile)) {
  for (const l of fs.readFileSync(resultsFile, 'utf8').trim().split('\n').filter(Boolean)) { const r = JSON.parse(l); ai.set(r.id, r); }
}
console.log(`AI verdicts loaded: ${ai.size.toLocaleString()}`);

if (!dryRun) { await connectDB(); await Product.syncIndexes(); }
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
  const a = p.ingredientId ? ai.get(p.ingredientId) : null;
  const final = combineVerdicts(p.glutenStatus, a?.verdict);
  if (a) { withAI++; if (final !== p.glutenStatus) aiChanged++; }
  counts[final]++;
  const reasons = a && final !== p.glutenStatus ? [a.reason, ...p.reasons.filter((r) => !/No gluten ingredients found/.test(r))] : p.reasons;
  const flagged = a && final !== p.glutenStatus ? [...new Set([...a.flagged, ...p.flaggedIngredients])] : p.flaggedIngredients;
  ops.push({
    updateOne: {
      // Never overwrite a verdict a user corrected by hand.
      filter: { barcode: p.barcode, statusSource: { $ne: 'user' } },
      update: {
        $set: {
          name: p.name, brand: p.brand, category: p.category, ingredientsText: p.ingredientsText, ingredients: p.ingredients,
          glutenStatus: final, statusSource: a ? 'ai' : 'rules', flaggedIngredients: flagged, reasons,
          ingredientId: p.ingredientId, dataSource: 'usda_bulk', lastChecked: now,
          ...(a ? { ai: { verdict: a.verdict, flagged: a.flagged, reason: a.reason, model: a.model, checkedAt: now } } : {}),
        },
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
