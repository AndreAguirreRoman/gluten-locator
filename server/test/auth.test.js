import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-secret';
const { hashPassword, verifyPassword, signToken, requireAuth, optionalAuth } = await import('../src/lib/auth.js');
const { distanceKm, readPoint } = await import('../src/lib/http.js');

const fakeReq = (token) => ({ get: (h) => (h.toLowerCase() === 'authorization' && token ? `Bearer ${token}` : undefined) });
const run = (mw, req) => new Promise((resolve) => mw(req, {}, (err) => resolve({ err, req })));

test('password hashing round-trips and rejects wrong passwords', async () => {
  const h = await hashPassword('correct horse');
  assert.match(h, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword('correct horse', h), true);
  assert.equal(await verifyPassword('wrong horse', h), false);
  assert.equal(await verifyPassword('x', 'garbage'), false);
  assert.notEqual(await hashPassword('same'), await hashPassword('same')); // random salt
});

test('requireAuth accepts a valid token and rejects missing/bad ones', async () => {
  const token = signToken({ _id: 'abc123', name: 'Andre' });
  const ok = await run(requireAuth, fakeReq(token));
  assert.equal(ok.err, undefined);
  assert.deepEqual(ok.req.user, { id: 'abc123', name: 'Andre' });
  assert.equal((await run(requireAuth, fakeReq())).err.status, 401);
  assert.match((await run(requireAuth, fakeReq(jwt.sign({ sub: 'x' }, 'other-secret')))).err.message, /expired|log in/);
});

test('optionalAuth never blocks', async () => {
  assert.equal((await run(optionalAuth, fakeReq('bad.token.here'))).req.user, null);
  assert.equal((await run(optionalAuth, fakeReq())).req.user, null);
});

test('geo helpers', () => {
  assert.deepEqual(readPoint({ lat: '40.2', lng: '-111.6' }), [-111.6, 40.2]);
  assert.equal(readPoint({ lat: '', lng: '' }), null);
  assert.equal(readPoint({ lat: '100', lng: '0' }), null);
  const provoToSLC = distanceKm([-111.6585, 40.2338], [-111.891, 40.7608]);
  assert.ok(provoToSLC > 60 && provoToSLC < 65, String(provoToSLC));
});
