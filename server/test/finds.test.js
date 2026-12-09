import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFilters, mergeFinds } from '../src/services/finds.js';

const matches = (q, name) => nameFilters(q).every((f) => new RegExp(f.name.$regex, f.name.$options).test(name));

test('search words ignore "GF/gluten-free", plurals and order', () => {
  assert.ok(matches('cinnamon rolls', 'GF Cinnamon Roll'));
  assert.ok(matches('gluten free cinnamon rolls', 'Cinnamon Rolls, Gluten Free'));
  assert.ok(matches('GF bread', 'Gluten-Free Sandwich Bread'));
  assert.ok(matches('cookies', 'Chocolate Chip Cookie'));
  assert.ok(matches('rolls cinnamon', 'Cinnamon Rolls'));
  assert.ok(!matches('cinnamon rolls', 'Dinner Rolls'));
  assert.ok(!matches('pie', 'Pizza'));
  assert.ok(matches('pies', 'Apple Pie'));
  assert.ok(!matches('pies', 'Pizza'));
  assert.ok(matches('brownies', 'Fudge Brownie'));
  assert.deepEqual(nameFilters('gluten free'), []); // nothing left to search for
});

const store = (name, lng, lat) => ({ _id: name, name, location: { type: 'Point', coordinates: [lng, lat] } });
const near = store('Bella’s Bakery', -111.66, 40.234);
const far = store('Far Mart', -111.9, 40.76);
const provo = [-111.6585, 40.2338];

test('packaged and made-here finds are merged, closest first, far ones dropped', () => {
  const finds = mergeFinds({
    point: provo,
    maxKm: 30,
    sightings: [
      { product: { name: 'GF Cinnamon Rolls', brand: 'Kinnikinnick', barcode: '1', glutenStatus: 'gluten_free' }, store: far, lastSeen: new Date(), reports: 1 },
    ],
    offerings: [
      { _id: 'o1', name: 'Cinnamon rolls', claim: 'dedicated_gf', confirmations: [], concerns: [], createdAt: new Date(), store: near },
    ],
  });
  assert.equal(finds.length, 1); // Far Mart is ~60 km away
  assert.equal(finds[0].kind, 'made_here');
  assert.equal(finds[0].status, 'customer_reported');
  assert.ok(finds[0].distanceKm < 1);
});

test('without a location, verified packaged items come before customer reports, then disputed ones', () => {
  const now = new Date();
  const finds = mergeFinds({
    sightings: [{ product: { name: 'Rolls', glutenStatus: 'gluten_free', barcode: '1' }, store: far, lastSeen: now, reports: 2 }],
    offerings: [
      { _id: 'a', name: 'Rolls', claim: 'menu_says', confirmations: [], concerns: [{ kind: 'shared_equipment' }], createdAt: now, store: near },
      { _id: 'b', name: 'Rolls', claim: 'staff_said', confirmations: [], concerns: [], createdAt: now, store: near },
    ],
  });
  assert.deepEqual(finds.map((f) => f.status), ['gluten_free', 'customer_reported', 'disputed']);
  assert.ok(finds[2].warnings.some((w) => /shared equipment/i.test(w)));
});
