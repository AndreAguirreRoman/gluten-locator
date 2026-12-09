// Step 2: send a queue file to the Message Batches API. Usage:
//   node scripts/batch-submit.js ../data/batch/ai-sample.jsonl     (test, ~200 requests)
//   node scripts/batch-submit.js ../data/batch/ai-queue.jsonl      (full run)
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { buildRequest, AI_MODEL } from '../src/services/aiClassifier.js';

const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/batch-submit.js <queue.jsonl>'); process.exit(1); }
if (!process.env.ANTHROPIC_API_KEY) { console.error('ANTHROPIC_API_KEY is missing from server/.env'); process.exit(1); }

const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const requests = rows.map(buildRequest);

// Split by both limits: 100,000 requests and 256 MB per batch (we stay well under, at ~150 MB).
const MAX_REQ = 100_000, MAX_BYTES = 150 * 1024 * 1024;
const chunks = [];
let cur = [], bytes = 0;
for (const r of requests) {
  const size = Buffer.byteLength(JSON.stringify(r));
  if (cur.length && (cur.length >= MAX_REQ || bytes + size > MAX_BYTES)) { chunks.push(cur); cur = []; bytes = 0; }
  cur.push(r); bytes += size;
}
if (cur.length) chunks.push(cur);

const client = new Anthropic();
const logFile = path.join(path.dirname(file), 'batches.json');
const log = fs.existsSync(logFile) ? JSON.parse(fs.readFileSync(logFile, 'utf8')) : [];

const alreadySent = new Set(log.filter((b) => b.queue === path.basename(file)).map((b) => b.part));
console.log(`${requests.length.toLocaleString()} requests → ${chunks.length} batch(es), model ${AI_MODEL}`);
if (alreadySent.size) console.log(`  parts already submitted: ${[...alreadySent].join(', ')} (skipping)`);
for (const [i, chunk] of chunks.entries()) {
  const part = i + 1;
  if (alreadySent.has(part)) continue;
  try {
    const batch = await client.messages.batches.create({ requests: chunk });
    log.push({ id: batch.id, queue: path.basename(file), part, totalParts: chunks.length, requests: chunk.length, createdAt: batch.created_at, status: batch.processing_status });
    fs.writeFileSync(logFile, JSON.stringify(log, null, 2));
    console.log(`  submitted part ${part}: ${batch.id} (${chunk.length.toLocaleString()} requests)`);
  } catch (err) {
    if (err.status === 429) {
      const left = chunks.length - log.filter((b) => b.queue === path.basename(file)).length;
      console.log(`\n⏸  Account limit reached: too many batch requests processing at once. ${left} part(s) still to send.`);
      console.log('   Wait until the submitted batches finish (npm run batch:collect), then run this same command again.');
      process.exit(0);
    }
    throw err;
  }
}
console.log(`\nSaved to ${logFile}. Most batches finish within an hour; check with: npm run batch:collect`);
