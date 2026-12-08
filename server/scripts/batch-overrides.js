// Step 3b: preview what aiOverrides.js changes in the batch AI verdicts. Read-only.
// import-products.js applies the same overrides when it loads ai-results.jsonl.
// Usage: node scripts/batch-overrides.js [--examples 5]
import fs from 'node:fs';
import path from 'node:path';
import { applyOverrides } from '../src/services/aiOverrides.js';

const args = process.argv.slice(2);
const nEx = args.includes('--examples') ? Number(args[args.indexOf('--examples') + 1]) : 5;
const DIR = path.resolve('../data/batch');
const readJsonl = (f) => fs.readFileSync(path.join(DIR, f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));

const queue = new Map(readJsonl('ai-queue.jsonl').map((q) => [q.id, q]));
const results = readJsonl('ai-results.jsonl');

const before = {}, after = {}, byRule = {}, moves = {}, examples = {};
let lists = 0, products = 0;
for (const r of results) {
  const q = queue.get(r.id) ?? {};
  const o = applyOverrides(r, q.ingredientsText);
  before[r.verdict] = (before[r.verdict] ?? 0) + 1;
  after[o.verdict] = (after[o.verdict] ?? 0) + 1;
  if (!o.override) continue;
  lists++; products += q.count ?? 1;
  byRule[o.override] = (byRule[o.override] ?? 0) + 1;
  const m = `${r.verdict} → ${o.verdict}`;
  moves[m] = (moves[m] ?? 0) + 1;
  (examples[o.override] ??= []).length < nEx && examples[o.override].push(`${String(q.name).slice(0, 45)}: [${r.flagged.join(', ')}] → [${o.flagged.join(', ')}]`);
}

console.log(`Overrides touch ${lists.toLocaleString()} ingredient lists (${products.toLocaleString()} products).\n`);
console.log('By rule:');
for (const [k, n] of Object.entries(byRule).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(20)} ${n}`);
console.log('\nVerdict changes:');
for (const [k, n] of Object.entries(moves).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(42)} ${n}`);
console.log('\nAI verdicts before → after:');
for (const v of ['gluten', 'possible_contamination', 'unknown', 'gluten_free']) console.log(`  ${v.padEnd(24)} ${String(before[v] ?? 0).padStart(7)} → ${after[v] ?? 0}`);
for (const [k, ex] of Object.entries(examples)) { console.log(`\n${k}:`); for (const e of ex) console.log(`  ${e}`); }
