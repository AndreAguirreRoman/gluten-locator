// Imports recipes from TheMealDB and keeps only the ones our gluten checker passes as gluten-free.
// Usage: npm run import:recipes            (writes to MongoDB)
//        npm run import:recipes -- --dry-run   (just prints what it would import)
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../src/db.js';
import { Recipe } from '../src/models/index.js';
import { MEALDB_BASE, mapMeal } from '../src/services/mealdb.js';

const dryRun = process.argv.includes('--dry-run');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchAllMeals() {
  const meals = new Map();
  for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
    const res = await fetch(`${MEALDB_BASE}/search.php?f=${letter}`, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`TheMealDB responded ${res.status} for "${letter}"`);
    const { meals: list } = await res.json();
    (list ?? []).forEach((m) => meals.set(m.idMeal, m));
    process.stderr.write(`\r  fetched ${meals.size} meals (…${letter})`);
    await sleep(250); // be polite to a free API
  }
  process.stderr.write('\n');
  return [...meals.values()];
}

try {
  const meals = await fetchAllMeals();
  const counts = { gluten_free: 0, possible_contamination: 0, gluten: 0, unknown: 0 };
  const keep = [];
  const flaggedCount = {};
  for (const m of meals) {
    const mapped = mapMeal(m);
    if (!mapped) continue;
    counts[mapped.glutenCheck.status]++;
    mapped.glutenCheck.flagged.forEach((f) => (flaggedCount[f] = (flaggedCount[f] ?? 0) + 1));
    if (mapped.glutenCheck.status === 'gluten_free') keep.push(mapped);
  }
  console.log(`TheMealDB recipes: ${meals.length}`);
  console.log(`  gluten-free (kept):      ${counts.gluten_free}`);
  console.log(`  possible contamination:  ${counts.possible_contamination}  (skipped)`);
  console.log(`  contains gluten:         ${counts.gluten}  (skipped)`);
  console.log('  most common reasons:', Object.entries(flaggedCount).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => `${k} ${n}`).join(', '));

  if (dryRun) {
    console.log('\nDry run, nothing written. A few that would be imported:');
    keep.slice(0, 8).forEach((k) => console.log(`  • ${k.data.title} (${k.data.ingredients.length} ingredients)`));
  } else {
    await connectDB();
    await Recipe.syncIndexes();
    const ops = keep.map(({ data, glutenCheck }) => ({
      updateOne: { filter: { source: 'themealdb', externalId: data.externalId }, update: { $set: { ...data, glutenCheck } }, upsert: true },
    }));
    // Drop earlier imports that no longer pass (e.g. after the checker got stricter).
    const keepIds = keep.map((k) => k.data.externalId);
    const removed = await Recipe.deleteMany({ source: 'themealdb', externalId: { $nin: keepIds } });
    const r = ops.length ? await Recipe.bulkWrite(ops, { ordered: false }) : { upsertedCount: 0, modifiedCount: 0 };
    console.log(`\nSaved: ${r.upsertedCount} new, ${r.modifiedCount} updated, ${removed.deletedCount} removed. Total recipes now: ${await Recipe.countDocuments()}`);
  }
} catch (err) {
  console.error('Import failed:', err.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState) await mongoose.disconnect();
}
