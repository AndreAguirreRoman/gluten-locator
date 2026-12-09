// Twice-a-year refresh: new USDA Branded Foods release → rules → Haiku ONLY for ingredient lists it hasn't seen → MongoDB.
//
//   npm run refresh                       check for a new USDA release; start or continue a refresh
//   npm run refresh -- --file <path.json> use a bulk file you already downloaded
//   npm run refresh -- --status           show where the current refresh is
//
// Safe to run as often as you like (e.g. weekly from cron): with no new release it just says "up to date".
// Each run moves the refresh one step forward: download → prepare → submit → (wait for Haiku) → collect → import.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.resolve(HERE, '..');
const DATA = path.resolve(SERVER, '../data');
const BATCH = path.join(DATA, 'batch');
const STATE_FILE = path.join(BATCH, 'refresh.json');
const DOWNLOAD_PAGE = 'https://fdc.nal.usda.gov/download-datasets';
const RELEASE_RE = /FoodData_Central_branded_food_json_(\d{4}-\d{2}-\d{2})\.zip/g;

const args = process.argv.slice(2);
const argValue = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
fs.mkdirSync(BATCH, { recursive: true });

const readState = () => (fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : { lastRelease: null, current: null, history: [] });
const saveState = (s) => fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
const log = (...m) => console.log(`[refresh ${new Date().toISOString().slice(0, 16).replace('T', ' ')}]`, ...m);

/** Runs one of our scripts and returns its exit code (output streams to this terminal / the cron log). */
function run(script, scriptArgs = [], { memory = true } = {}) {
  const r = spawnSync(process.execPath, [...(memory ? ['--max-old-space-size=3000'] : []), path.join(HERE, script), ...scriptArgs], { cwd: SERVER, stdio: 'inherit' });
  return r.status ?? 1;
}

/** Newest Branded Foods JSON release listed on USDA's download page. */
export async function latestRelease(html) {
  if (html === undefined) {
    const res = await fetch(DOWNLOAD_PAGE, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`USDA download page responded ${res.status}`);
    html = await res.text();
  }
  // Prefer the exact link on the page; fall back to USDA's usual download path.
  const links = [...html.matchAll(/href="([^"]*FoodData_Central_branded_food_json_(\d{4}-\d{2}-\d{2})\.zip)"/g)].map((m) => ({ href: m[1], date: m[2] }));
  const dates = [...new Set([...html.matchAll(RELEASE_RE)].map((m) => m[1]))].sort();
  if (!dates.length) return null;
  const date = dates.at(-1);
  const href = links.find((l) => l.date === date)?.href;
  const url = href ? new URL(href, DOWNLOAD_PAGE).href : `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_json_${date}.zip`;
  return { date, url };
}

async function download(release) {
  const zip = path.join(DATA, `FoodData_Central_branded_food_json_${release.date}.zip`);
  const json = path.join(DATA, `FoodData_Central_branded_food_json_${release.date}.json`);
  if (fs.existsSync(json)) return json;
  if (!fs.existsSync(zip)) {
    log(`downloading ${release.url} (a few hundred MB)…`);
    const res = await fetch(release.url);
    if (!res.ok || !res.body) throw new Error(`download failed: ${res.status}`);
    const { Readable } = await import('node:stream');
    const { pipeline } = await import('node:stream/promises');
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(`${zip}.part`));
    fs.renameSync(`${zip}.part`, zip);
  }
  log('unzipping…');
  const u = spawnSync('unzip', ['-o', zip, '-d', DATA], { stdio: 'inherit' });
  if (u.status !== 0) throw new Error('unzip failed (is the unzip command installed?)');
  const found = fs.readdirSync(DATA).find((f) => f.startsWith('FoodData_Central_branded_food_json') && f.endsWith('.json') && f.includes(release.date));
  if (!found) throw new Error(`no .json found in ${zip}`);
  return path.join(DATA, found);
}

/** Are all parts of this queue submitted and finished? */
function batchProgress(queue) {
  const file = path.join(BATCH, 'batches.json');
  const mine = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).filter((b) => b.queue === queue) : [];
  const total = mine[0]?.totalParts ?? 0;
  return { submitted: mine.length, total, allSubmitted: total > 0 && mine.length >= total, ended: mine.filter((b) => b.status === 'ended').length };
}

async function main() {
  const state = readState();

  if (args.includes('--status')) {
    console.log(JSON.stringify({ ...state, progress: state.current ? batchProgress(state.current.queue) : null }, null, 2));
    return;
  }

  // 1. Start a new refresh if none is running and there's something new.
  if (!state.current) {
    let file = argValue('--file'), release;
    if (file) {
      release = { date: (file.match(/(\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? new Date().toISOString().slice(0, 10) };
    } else {
      release = await latestRelease();
      if (!release) throw new Error('Could not find a Branded Foods JSON download on the USDA page. Download it by hand and use --file.');
      if (state.lastRelease && release.date <= state.lastRelease) { log(`up to date (latest USDA release ${release.date} was already imported).`); return; }
      file = await download(release);
    }
    state.current = { release: release.date, file: path.resolve(file), queue: `ai-queue-${release.date}.jsonl`, step: 'prepare', startedAt: new Date().toISOString() };
    saveState(state);
    log(`starting refresh for USDA release ${release.date}`);
  }

  const cur = state.current;

  // 2. Rules engine over every product; queue only ingredient lists without an AI verdict yet.
  if (cur.step === 'prepare') {
    if (run('batch-prepare.js', [cur.file, '--only-new', '--queue', cur.queue])) throw new Error('prepare failed');
    const lines = fs.readFileSync(path.join(BATCH, cur.queue), 'utf8').split('\n').filter((l) => l.trim()).length;
    cur.newLists = lines;
    cur.step = lines ? 'submit' : 'import';
    saveState(state);
    log(lines ? `${lines.toLocaleString()} new ingredient lists need an AI check.` : 'no new ingredient lists, nothing to send to Haiku.');
  }

  // 3. Send the new lists to the Message Batches API (resumes if the account limit stopped it last time).
  if (cur.step === 'submit') {
    if (run('batch-submit.js', [path.join(BATCH, cur.queue)], { memory: false })) throw new Error('submit failed');
    const p = batchProgress(cur.queue);
    if (!p.allSubmitted) { log(`submitted ${p.submitted}/${p.total || '?'} parts; the rest go next run (account limit).`); return; }
    cur.step = 'collect';
    saveState(state);
  }

  // 4. When Haiku is done, download the verdicts (added to ai-results.jsonl, keyed by ingredient list).
  if (cur.step === 'collect') {
    if (run('batch-collect.js', [cur.queue], { memory: false })) throw new Error('collect failed');
    const p = batchProgress(cur.queue);
    if (p.ended < p.total) { log(`Haiku is still working (${p.ended}/${p.total} parts done). Run again later.`); return; }
    cur.step = 'import';
    saveState(state);
  }

  // 5. Load everything into MongoDB: new products, reformulated ones, and verdicts (more cautious of rules vs. AI).
  if (cur.step === 'import') {
    if (run('import-products.js')) throw new Error('import failed');
    state.history.push({ release: cur.release, newLists: cur.newLists ?? 0, startedAt: cur.startedAt, finishedAt: new Date().toISOString() });
    state.lastRelease = cur.release;
    state.current = null;
    saveState(state);
    log(`refresh for ${cur.release} is done.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error('[refresh] failed:', err.message, '\nFix the problem and run it again; it continues where it stopped.'); process.exitCode = 1; });
}
