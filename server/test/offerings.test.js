import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offeringStatus, toOfferingResponse } from '../src/services/offeringTrust.js';

const now = Date.parse('2026-12-07T00:00:00Z');
const base = { _id: 'o1', name: 'GF cinnamon roll', claim: 'staff_said', sharedKitchen: 'unknown', createdBy: 'u1', createdAt: new Date(now - 86400000), confirmations: [], concerns: [] };

test('customer reports are blue, never verified gluten-free', () => {
  const s = offeringStatus(base, now);
  assert.equal(s.status, 'customer_reported');
  assert.equal(s.confirmCount, 1);
  assert.deepEqual(s.warnings, []);
});

test('any push back turns it orange with the reason shown', () => {
  const s = offeringStatus({ ...base, concerns: [{ userId: 'u2', kind: 'reaction', at: new Date(now) }] }, now);
  assert.equal(s.status, 'disputed');
  assert.match(s.warnings[0], /reaction/);
});

test('a shared kitchen is a warning even without push back', () => {
  const s = offeringStatus({ ...base, sharedKitchen: 'yes' }, now);
  assert.equal(s.status, 'disputed');
  assert.match(s.warnings[0], /wheat/);
});

test('old reports are flagged as not recently confirmed', () => {
  const s = offeringStatus({ ...base, createdAt: new Date(now - 400 * 86400000) }, now);
  assert.ok(s.warnings.some((w) => /6 months/.test(w)));
  const fresh = offeringStatus({ ...base, createdAt: new Date(now - 400 * 86400000), confirmations: [{ userId: 'u3', at: new Date(now - 86400000) }] }, now);
  assert.ok(!fresh.warnings.some((w) => /6 months/.test(w)));
});

test('dedicated GF kitchens rank above staff-said, disputed items rank last', () => {
  const dedicated = offeringStatus({ ...base, claim: 'dedicated_gf' }, now).rank;
  const staff = offeringStatus(base, now).rank;
  const disputed = offeringStatus({ ...base, claim: 'dedicated_gf', concerns: [{ userId: 'u2', kind: 'other' }] }, now).rank;
  assert.ok(dedicated > staff && staff > disputed);
});

test('response marks what this user already did', () => {
  const r = toOfferingResponse({ ...base, confirmations: [{ userId: 'u2', at: new Date() }] }, 'u2');
  assert.equal(r.iConfirmed, true);
  assert.equal(r.canDelete, false);
  assert.equal(toOfferingResponse(base, 'u1').canDelete, true);
});
