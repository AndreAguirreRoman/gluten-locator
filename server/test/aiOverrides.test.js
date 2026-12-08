import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOverrides, YEAST_REASON } from '../src/services/aiOverrides.js';

const ai = (verdict, flagged = [], reason = 'model reason') => ({ id: 'x', verdict, flagged, reason });

test('gluten-free ingredients alone are cleared', () => {
  for (const f of [['mustard flour'], ['mustard bran', 'Mustard Flour*'], ['gram flour'], ['soy flour'], ["baker's yeast extract"], ['organic bakers yeast']]) {
    const o = applyOverrides(ai('gluten', f), 'x');
    assert.equal(o.verdict, 'gluten_free', f.join());
    assert.equal(o.override, 'safe_flags');
  }
  assert.equal(applyOverrides(ai('possible_contamination', ['mustard flour'])).verdict, 'gluten_free');
});

test('look-alikes are not cleared', () => {
  for (const f of [['soy sauce'], ['soysauce(salt)'], ['mustard (vinegar, wheat flour)'], ['flour'], ["brewer's yeast"]]) {
    assert.notEqual(applyOverrides(ai('gluten', f)).verdict, 'gluten_free', f.join());
  }
});

test('mixed flags keep the verdict but drop the safe items', () => {
  const o = applyOverrides(ai('possible_contamination', ['mustard flour', 'natural flavors']), 'x');
  assert.equal(o.verdict, 'possible_contamination');
  assert.deepEqual(o.flagged, ['natural flavors']);
});

test('yeast extract is never gluten_free and gets one consistent reason', () => {
  const up = applyOverrides(ai('gluten_free'), 'Corn, salt, yeast extract, spices');
  assert.equal(up.verdict, 'possible_contamination');
  assert.equal(up.reason, YEAST_REASON);
  const same = applyOverrides(ai('possible_contamination', ['autolyzed yeast extract']), 'autolyzed yeast extract');
  assert.equal(same.reason, YEAST_REASON);
  // Baker's yeast extract alone is fine.
  assert.equal(applyOverrides(ai('gluten_free'), "Rice, baker's yeast extract").verdict, 'gluten_free');
  // A stricter AI verdict is never softened.
  assert.equal(applyOverrides(ai('gluten', ['wheat', 'yeast extract']), 'wheat, yeast extract').verdict, 'gluten');
});

test('gluten-free oats stay flagged by default', () => {
  assert.equal(applyOverrides(ai('possible_contamination', ['gluten free oats'])).verdict, 'possible_contamination');
});
