import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { autocomplete, placeDetails, parseSuggestions, parseDetails } from '../src/services/places.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; delete process.env.GOOGLE_PLACES_API_KEY; });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('autocomplete sends key, location bias, origin and session; parses suggestions', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), init, body: JSON.parse(init.body) };
    return json({ suggestions: [
      { placePrediction: { placeId: 'ChIJbellas123', text: { text: "Bella's Market, 123 N Main St, Provo, UT" },
        structuredFormat: { mainText: { text: "Bella's Market" }, secondaryText: { text: '123 N Main St, Provo, UT, USA' } }, distanceMeters: 1534, types: ['grocery_store'] } },
      { queryPrediction: { text: { text: 'bellas near me' } } },
    ] });
  };
  const out = await autocomplete("Bella's", { lat: 40.23, lng: -111.66, sessionToken: 'sess-1' });
  assert.equal(seen.url, 'https://places.googleapis.com/v1/places:autocomplete');
  assert.equal(seen.init.headers['X-Goog-Api-Key'], 'test-key');
  assert.equal(seen.body.sessionToken, 'sess-1');
  assert.deepEqual(seen.body.origin, { latitude: 40.23, longitude: -111.66 });
  assert.equal(seen.body.locationBias.circle.radius, 30000);
  assert.deepEqual(out, [{ placeId: 'ChIJbellas123', name: "Bella's Market", secondary: '123 N Main St, Provo, UT, USA', distanceKm: 1.53, types: ['grocery_store'] }]);
});

test('autocomplete without a location sends no bias', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  let body;
  globalThis.fetch = async (url, init) => { body = JSON.parse(init.body); return json({}); };
  assert.deepEqual(await autocomplete('smiths'), []);
  assert.equal(body.locationBias, undefined);
  assert.equal(body.origin, undefined);
});

test('place details asks only for Essentials fields and keeps the session', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), headers: init.headers };
    return json({ id: 'ChIJbellas123', location: { latitude: 40.2338, longitude: -111.6585 }, shortFormattedAddress: '123 N Main St, Provo',
      addressComponents: [
        { longText: '123', shortText: '123', types: ['street_number'] },
        { longText: 'North Main Street', shortText: 'N Main St', types: ['route'] },
        { longText: 'Provo', shortText: 'Provo', types: ['locality', 'political'] },
      ] });
  };
  const p = await placeDetails('ChIJbellas123', { sessionToken: 'sess-1' });
  assert.equal(seen.url, 'https://places.googleapis.com/v1/places/ChIJbellas123?sessionToken=sess-1');
  assert.equal(seen.headers['X-Goog-FieldMask'], 'id,shortFormattedAddress,formattedAddress,location,addressComponents');
  assert.ok(!seen.headers['X-Goog-FieldMask'].includes('displayName')); // Pro tier: never requested
  assert.deepEqual(p, { placeId: 'ChIJbellas123', address: '123 N Main St', city: 'Provo', lat: 40.2338, lng: -111.6585 });
});

test('bad place ids and Google errors become clear HTTP errors', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  await assert.rejects(placeDetails('../../etc'), (e) => e.status === 400);
  globalThis.fetch = async () => json({ error: { message: 'API key not valid' } }, 403);
  await assert.rejects(autocomplete('x'), (e) => e.status === 502 && /manually/.test(e.message));
  globalThis.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(autocomplete('x'), (e) => e.status === 503);
});

test('details without a location is rejected; missing street falls back to the short address', () => {
  assert.throws(() => parseDetails({ id: 'x' }), (e) => e.status === 502);
  assert.equal(parseDetails({ id: 'x', location: { latitude: 1, longitude: 2 }, shortFormattedAddress: 'Riverwoods, Provo' }).address, 'Riverwoods');
  assert.deepEqual(parseSuggestions({}), []);
});
