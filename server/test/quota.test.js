import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Usage } from '../src/models/index.js';
import { takeLabelQuota, labelQuotaLeft, LABEL_PER_USER, today } from '../src/services/quota.js';

// In-memory stand-in for the usages collection.
let store;
beforeEach(() => {
  store = new Map();
  Usage.findOneAndUpdate = async ({ _id }, update) => {
    const doc = store.get(_id) ?? { _id, count: 0 };
    doc.count += update.$inc.count;
    store.set(_id, doc);
    return { ...doc };
  };
  Usage.updateOne = async ({ _id, count }, update) => {
    const doc = store.get(_id);
    if (doc && (!count || doc.count > count.$gt)) doc.count += update.$inc.count;
  };
  Usage.findById = (_id) => ({ lean: async () => store.get(_id) ?? null });
});

test('each user gets LABEL_PER_USER photos per day, then 429', async () => {
  for (let i = 1; i <= LABEL_PER_USER; i++) assert.equal((await takeLabelQuota('u1')).left, LABEL_PER_USER - i);
  await assert.rejects(takeLabelQuota('u1'), (e) => e.status === 429 && /tomorrow/.test(e.message));
  assert.equal(await labelQuotaLeft('u1'), 0);
  assert.equal((await takeLabelQuota('u2')).left, LABEL_PER_USER - 1); // other users unaffected
});

test('refund gives the photo back when the AI failed', async () => {
  const q = await takeLabelQuota('u3');
  assert.equal(await labelQuotaLeft('u3'), LABEL_PER_USER - 1);
  await q.refund();
  assert.equal(await labelQuotaLeft('u3'), LABEL_PER_USER);
  assert.equal(store.get(`label:${today()}:all`).count, 0);
});

test('day is computed in Mountain Time', () => {
  // 2026-12-07 05:00 UTC is still Dec 6 in Denver
  assert.equal(today(new Date('2026-12-07T05:00:00Z')), '2026-12-06');
});

test('Google Places calls are capped per day', async () => {
  const { takePlacesQuota, PLACES_GLOBAL } = await import('../src/services/quota.js');
  for (let i = 0; i < PLACES_GLOBAL; i++) assert.equal(await takePlacesQuota(), true);
  assert.equal(await takePlacesQuota(), false);
});
