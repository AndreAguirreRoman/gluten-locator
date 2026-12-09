import { test } from 'node:test';
import assert from 'node:assert/strict';
import { certificationState, ingredientFingerprint, applyReport, CERT_MAX_AGE_DAYS } from '../src/services/certification.js';

const verifiedAt = new Date('2026-12-08T12:00:00Z');
const product = (over = {}) => {
  const p = { ingredientsText: 'Rice flour, sugar, eggs', ...over };
  p.certification = { mark: 'GFCO Certified Gluten-Free', verifiedAt, verifiedBy: 'u1', ingredientFingerprint: ingredientFingerprint({ ingredientsText: 'Rice flour, sugar, eggs' }), reports: [], ...over.certification };
  return p;
};

test('a fresh certification with the same ingredients is valid', () => {
  assert.equal(certificationState(product(), new Date('2027-01-01')).status, 'valid');
  assert.equal(certificationState({}).status, 'none');
});

test('expires 12 months after the photo', () => {
  const later = new Date(verifiedAt.getTime() + (CERT_MAX_AGE_DAYS + 1) * 86400000);
  assert.equal(certificationState(product(), later).status, 'expired');
});

test('expires when the ingredient list changes (reformulated product)', () => {
  const p = product({ ingredientsText: 'Rice flour, sugar, eggs, wheat starch' });
  assert.equal(certificationState(p, new Date('2027-01-01')).status, 'ingredients_changed');
  // Same list written slightly differently still matches.
  assert.equal(certificationState(product({ ingredientsText: 'RICE FLOUR, SUGAR, EGGS.' }), new Date('2027-01-01')).status, 'valid');
});

test('two different people reporting it removes the badge; repeat reports do not count twice', () => {
  const c = product().certification;
  assert.equal(applyReport(c, 'u2'), 'reported');
  assert.equal(applyReport(c, 'u2'), 'already_reported');
  assert.equal(applyReport(c, 'u3'), 'removed');
  assert.equal(certificationState({ ...product(), certification: c }).status, 'removed');
});

test('the person who added it can remove it alone', () => {
  const c = product().certification;
  assert.equal(applyReport(c, 'u1'), 'removed');
});
