// End-to-end check of every API route against your real database. Creates a throwaway user, store,
// sighting and recipe, checks the responses, then deletes everything it created.
// Usage: npm run smoke:api   (run `npm run seed:recipes` first so recipe matching has data)
import 'dotenv/config';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB } from '../src/db.js';
import { User, Product, Recipe, Store, Sighting, Offering } from '../src/models/index.js';

const TAG = `smoke${Date.now()}`;
let base, server, passed = 0;
const created = { users: [], stores: [], recipes: [], sightings: [] };

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, json };
}
function check(label, cond, detail) {
  if (!cond) throw new Error(`${label} — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
  passed++;
  console.log(`  ✔ ${label}`);
}

try {
  if (!process.env.JWT_SECRET) throw new Error('Add JWT_SECRET to server/.env first (any long random string).');
  await connectDB();
  await Promise.all([User, Product, Recipe, Store, Sighting, Offering].map((m) => m.syncIndexes()));
  server = app.listen(0);
  base = `http://localhost:${server.address().port}`;

  console.log('Auth');
  let r = await call('POST', '/auth/register', { body: { name: 'Smoke Test', email: `${TAG}@example.com`, password: 'password123' } });
  check('register', r.status === 201 && r.json.token, r);
  created.users.push(r.json.user.id);
  const token = r.json.token;
  check('duplicate email is 409', (await call('POST', '/auth/register', { body: { name: 'x', email: `${TAG}@example.com`, password: 'password123' } })).status === 409);
  check('wrong password is 401', (await call('POST', '/auth/login', { body: { email: `${TAG}@example.com`, password: 'nope-nope' } })).status === 401);
  r = await call('POST', '/auth/login', { body: { email: `${TAG}@example.com`, password: 'password123' } });
  check('login', r.status === 200 && r.json.token, r);
  r = await call('GET', '/auth/me', { token });
  check('me', r.json?.user?.email === `${TAG}@example.com`, r);
  check('no token is 401', (await call('POST', '/recipes', { body: {} })).status === 401);

  console.log('Recipes');
  r = await call('GET', '/recipes');
  check(`list (${r.json?.recipes?.length} recipes)`, r.status === 200, r);
  if (!r.json.recipes.length) console.log('    (no recipes yet — run npm run seed:recipes)');
  r = await call('POST', '/recipes/match', { body: { have: ['rice', 'eggs', 'frozen peas', 'green onions', 'tamari'], mode: 'strict' } });
  check('strict match', r.status === 200 && r.json.recipes.every((x) => x.missing.length === 0), r);
  r = await call('POST', '/recipes/match', { body: { have: ['chicken', 'potatoes'], mode: 'flexible' } });
  check(`flexible match (${r.json?.recipes?.length} found)`, r.status === 200, r);
  r = await call('POST', '/recipes', { token, body: { title: `Pancakes ${TAG}`, ingredients: [{ quantity: '1 cup', item: 'flour' }, { item: 'egg' }] } });
  check('recipe with wheat flour is rejected (422)', r.status === 422 && r.json.flagged?.length, r);
  r = await call('POST', '/recipes', { token, body: { title: `GF Pancakes ${TAG}`, prepMinutes: 15, tags: 'breakfast', ingredients: [{ quantity: '1 cup', item: 'gluten-free flour' }, { quantity: '1', item: 'eggs' }, { quantity: '1 cup', item: 'milk' }], steps: ['Mix', 'Cook'] } });
  check('create recipe', r.status === 201 && r.json.recipe.glutenCheck?.status !== 'gluten', r);
  const recipeId = r.json.recipe._id;
  created.recipes.push(recipeId);
  r = await call('GET', `/recipes/${recipeId}`, { token });
  check('get recipe (owner can edit)', r.json?.recipe?.canEdit === true, r);
  r = await call('GET', '/recipes?mine=1', { token });
  check('my recipes', r.json?.recipes?.some((x) => x._id === recipeId), r);
  check('bad id is 400', (await call('GET', '/recipes/not-an-id')).status === 400);
  r = await call('GET', '/recipes/ingredients');
  check('ingredient list', r.status === 200 && Array.isArray(r.json.items), r);

  console.log('Stores & sightings');
  const provo = { lat: 40.2338, lng: -111.6585 };
  r = await call('POST', '/stores', { token, body: { name: `Smoke Market ${TAG}`, city: 'Provo', ...provo } });
  check('create store', r.status === 201, r);
  const storeId = r.json.store._id;
  created.stores.push(storeId);
  r = await call('POST', '/stores', { token, body: { name: `smoke market ${TAG}`, lat: provo.lat + 0.0005, lng: provo.lng } });
  check('same store nearby is not duplicated', r.json?.existing === true && r.json.store._id === storeId, r);
  r = await call('GET', `/stores?lat=${provo.lat}&lng=${provo.lng}&radiusKm=5`);
  check('stores near me', r.json?.stores?.some((s) => s._id === storeId && s.distanceKm < 1), r);
  const product = await Product.findOne({ glutenStatus: 'gluten_free' }).select('barcode name').lean();
  check('a product exists in the database', product, 'products collection is empty — run the import');
  r = await call('POST', '/sightings', { token, body: { barcode: product.barcode, storeId, price: 4.99, note: 'smoke test' } });
  check(`report sighting of "${product.name}"`, r.status === 201, r);
  created.sightings.push(r.json.sighting._id);
  r = await call('GET', `/products/${product.barcode}/stores?lat=${provo.lat}&lng=${provo.lng}`);
  check('where to buy ($lookup)', r.json?.stores?.some((s) => String(s.store._id) === storeId && s.lastPrice === 4.99), r);
  r = await call('GET', `/stores/${storeId}`);
  check('store page lists the product', r.json?.sightings?.some((s) => s.product.barcode === product.barcode), r);

  console.log('Bakery items (customer reports)');
  r = await call('POST', '/offerings', { token, body: { storeId, name: 'GF cinnamon roll', claim: 'staff_said', sharedKitchen: 'unknown' } });
  check('report an item', r.status === 201 && r.json.offering.status === 'customer_reported', r);
  const offeringId = r.json.offering._id;
  r = await call('POST', '/offerings', { token, body: { storeId, name: 'gf Cinnamon Roll', claim: 'staff_said' } });
  check('same item again is not duplicated', r.json?.existing === true && r.json.offering._id === offeringId, r);
  r = await call('POST', `/offerings/${offeringId}/concern`, { token, body: { kind: 'shared_equipment' } });
  check('push back turns it orange (disputed)', r.json?.offering?.status === 'disputed' && r.json.offering.warnings.length, r);
  r = await call('GET', `/offerings?storeId=${storeId}`, { token });
  check('list items at store', r.json?.offerings?.[0]?._id === offeringId && r.json.offerings[0].iConcerned, r);
  r = await call('GET', `/stores?lat=${provo.lat}&lng=${provo.lng}&radiusKm=5`);
  check('store shows item count', r.json?.stores?.find((s) => s._id === storeId)?.offeringCount === 1, r);
  check('delete item', (await call('DELETE', `/offerings/${offeringId}`, { token })).status === 204);

  console.log('Cleanup through the API');
  check('delete sighting', (await call('DELETE', `/sightings/${created.sightings.pop()}`, { token })).status === 204);
  check('delete recipe', (await call('DELETE', `/recipes/${created.recipes.pop()}`, { token })).status === 204);

  console.log(`\n✅ ${passed} checks passed.`);
} catch (err) {
  console.error(`\n❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  await Promise.all([
    Sighting.deleteMany({ $or: [{ _id: { $in: created.sightings } }, { storeId: { $in: created.stores } }] }),
    Offering.deleteMany({ storeId: { $in: created.stores } }),
    Recipe.deleteMany({ _id: { $in: created.recipes } }),
    Store.deleteMany({ _id: { $in: created.stores } }),
    User.deleteMany({ _id: { $in: created.users } }),
  ]).catch(() => {});
  server?.close();
  await mongoose.disconnect();
}
