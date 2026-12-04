// Step 3: check batch status; when done, download results and compare AI vs. rules.
// Usage: node scripts/batch-collect.js [queue-name]   (default: all submitted batches)
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { parseVerdict, combineVerdicts, costOf } from '../src/services/aiClassifier.js';

const DIR = path.resolve('../data/batch');
const logFile = path.join(DIR, 'batches.json');
if (!fs.existsSync(logFile)) { console.error('No batches submitted yet (data/batch/batches.json missing).'); process.exit(1); }
const only = process.argv[2];
const log = JSON.parse(fs.readFileSync(logFile, 'utf8')).filter((b) => !only || b.queue.includes(only));
const client = new Anthropic();

// Status
let allDone = true;
for (const b of log) {
  const batch = await client.messages.batches.retrieve(b.id);
  b.status = batch.processing_status;
  const c = batch.request_counts;
  console.log(`${b.id}  ${b.queue} part ${b.part}: ${batch.processing_status}  (ok ${c.succeeded}, processing ${c.processing}, errored ${c.errored}, expired ${c.expired})`);
  if (batch.processing_status !== 'ended') allDone = false;
}
if (!allDone) { console.log('\nNot finished yet. Run this again in a few minutes.'); process.exit(0); }

// Download results
const queueRows = new Map();
for (const q of new Set(log.map((b) => b.queue))) {
  for (const l of fs.readFileSync(path.join(DIR, q), 'utf8').trim().split('\n')) { const r = JSON.parse(l); queueRows.set(r.id, r); }
}
const resultsFile = path.join(DIR, 'ai-results.jsonl');
const done = new Set(fs.existsSync(resultsFile) ? fs.readFileSync(resultsFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : []);
const out = fs.createWriteStream(resultsFile, { flags: 'a' });

const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const matrix = {}; const disagreements = []; let failed = 0, parsed = 0;
const errorKinds = {};
for (const b of log) {
  for await (const r of await client.messages.batches.results(b.id)) {
    if (r.result.type !== 'succeeded') {
      failed++;
      const e = r.result.error?.error ?? r.result.error ?? {};
      const k = `${r.result.type}: ${e.type ?? ''} ${e.message ?? JSON.stringify(r.result).slice(0, 300)}`;
      errorKinds[k] = (errorKinds[k] ?? 0) + 1;
      continue;
    }
    const msg = r.result.message;
    for (const k of Object.keys(usage)) usage[k] += msg.usage?.[k] ?? 0;
    const v = parseVerdict(msg);
    if (!v) { failed++; continue; }
    parsed++;
    const q = queueRows.get(r.custom_id) ?? {};
    const key = `${q.bucket} → ${v.verdict}`;
    matrix[key] = (matrix[key] ?? 0) + 1;
    if (v.verdict !== q.rulesStatus) disagreements.push({ bucket: q.bucket, rules: q.rulesStatus, ai: v.verdict, final: combineVerdicts(q.rulesStatus, v.verdict), flagged: v.flagged.join(', '), reason: v.reason, name: q.name });
    if (!done.has(r.custom_id)) out.write(JSON.stringify({ id: r.custom_id, ...v, model: msg.model }) + '\n');
  }
}
await new Promise((res) => out.end(res));
fs.writeFileSync(logFile, JSON.stringify(JSON.parse(fs.readFileSync(logFile, 'utf8')).map((b) => log.find((x) => x.id === b.id) ?? b), null, 2));

if (Object.keys(errorKinds).length) {
  console.log('\nErrors from the API:');
  for (const [k, n] of Object.entries(errorKinds).sort((a, b) => b[1] - a[1]).slice(0, 5)) console.log(`  ${n} × ${k}`);
}
const cost = costOf(usage);
console.log(`\nParsed ${parsed.toLocaleString()} verdicts (${failed} failed) → batch/ai-results.jsonl`);
console.log(`Actual cost: $${cost.toFixed(4)}  (~$${(cost / Math.max(parsed, 1) * 1000).toFixed(3)} per 1,000 lists)`);
console.log(`Tokens: in ${usage.input_tokens.toLocaleString()}, cache read ${usage.cache_read_input_tokens.toLocaleString()}, cache write ${usage.cache_creation_input_tokens.toLocaleString()}, out ${usage.output_tokens.toLocaleString()}`);
console.log('\nRules bucket → AI verdict');
for (const [k, n] of Object.entries(matrix).sort()) console.log(`  ${k.padEnd(48)} ${n}`);
fs.writeFileSync(path.join(DIR, `summary-${only || 'all'}.json`), JSON.stringify({ parsed, failed, cost, usage, matrix, collectedAt: new Date() }, null, 2));
const report = path.join(DIR, `disagreements-${only || 'all'}.json`);
fs.writeFileSync(report, JSON.stringify(disagreements, null, 2));
console.log(`\n${disagreements.length} disagreements saved to ${path.relative(process.cwd(), report)}. First 15:`);
for (const d of disagreements.slice(0, 15)) console.log(`  [${d.rules} → ${d.ai}] ${String(d.name).slice(0, 40)}: ${d.flagged || '-'} (${d.reason})`);
