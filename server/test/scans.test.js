import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Scan } from '../src/models/index.js';
import { recordScan, REPEAT_WINDOW_MS } from '../src/services/scanHistory.js';

// In-memory stand-in for the scans collection.
let rows;
beforeEach(() => {
  rows = [];
  Scan.findOneAndUpdate = async (q, { $set }) => {
    const r = rows.find((x) => x.userId === q.userId && x.barcode === q.barcode && x.scannedAt >= q.scannedAt.$gte);
    if (!r) return null;
    Object.assign(r, $set);
    return r;
  };
  Scan.create = async (doc) => { rows.push({ ...doc }); return doc; };
});

const cheerios = { _id: 'p1', barcode: '16000275287', name: 'Cheerios', brand: 'General Mills', glutenStatus: 'possible_contamination' };

test('anonymous scans and products without a barcode are not recorded', async () => {
  assert.equal(await recordScan(null, cheerios), null);
  assert.equal(await recordScan('u1', {}), null);
  assert.equal(rows.length, 0);
});

test('a scan is recorded with the verdict shown at that time', async () => {
  await recordScan('u1', cheerios);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].glutenStatus, 'possible_contamination');
  assert.equal(rows[0].name, 'Cheerios');
});

test('scanning the same item again within 10 minutes updates instead of duplicating', async () => {
  const t0 = new Date('2026-12-08T20:00:00Z');
  await recordScan('u1', cheerios, t0);
  await recordScan('u1', cheerios, new Date(+t0 + 60e3));
  assert.equal(rows.length, 1);
  assert.equal(+rows[0].scannedAt, +t0 + 60e3);
  await recordScan('u1', cheerios, new Date(+t0 + REPEAT_WINDOW_MS + 120e3));
  assert.equal(rows.length, 2); // later on, it's a new entry
  await recordScan('u2', cheerios, t0);
  assert.equal(rows.length, 3); // other users have their own history
});

test('not-found barcodes are recorded as unknown', async () => {
  await recordScan('u1', { barcode: '123456789012', glutenStatus: 'unknown' });
  assert.equal(rows[0].glutenStatus, 'unknown');
});

test('a database error never breaks scanning', async () => {
  Scan.findOneAndUpdate = async () => { throw new Error('db down'); };
  assert.equal(await recordScan('u1', cheerios), null);
});
