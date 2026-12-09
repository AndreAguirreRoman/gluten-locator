import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { lookupUSDA, lookupOFF, lookupBarcode, normalizeBarcode } from '../src/services/productSources.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const mockFetch = (handler) => { globalThis.fetch = async (url) => handler(String(url)); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('normalizeBarcode treats UPC-A and EAN-13 the same', () => {
  assert.equal(normalizeBarcode('016000275287'), normalizeBarcode('0016000275287'));
});

test('USDA: picks the exact UPC match, ignores fuzzy results', async () => {
  mockFetch(() => json({ foods: [
    { fdcId: 1, gtinUpc: '999999999999', description: 'WRONG', ingredients: 'X' },
    { fdcId: 2, gtinUpc: '016000275287', description: 'CHEERIOS CEREAL', brandOwner: 'General Mills', ingredients: 'WHOLE GRAIN OATS, CORN STARCH, SUGAR, SALT', publishedDate: '2024-01-01' },
  ] }));
  const p = await lookupUSDA('016000275287', 'TEST');
  assert.equal(p.name, 'Cheerios Cereal');
  assert.equal(p.brand, 'General Mills');
  assert.equal(p.dataSource, 'usda');
  assert.match(p.ingredientsText, /OATS/);
});

test('USDA: no exact match returns null', async () => {
  mockFetch(() => json({ foods: [{ gtinUpc: '123', description: 'other' }] }));
  assert.equal(await lookupUSDA('016000275287', 'TEST'), null);
});

test('OFF: maps traces to may-contain warnings', async () => {
  mockFetch(() => json({ status: 1, product: { product_name: 'Almonds', brands: 'Blue Diamond, Foo', ingredients_text: 'almonds, salt', traces_tags: ['en:gluten'], labels_tags: ['en:gluten-free'] } }));
  const p = await lookupOFF('041570054161');
  assert.equal(p.brand, 'Blue Diamond');
  assert.deepEqual(p.warnings, ['may contain gluten']);
  assert.equal(p.labeledGlutenFree, true);
});

test('lookupBarcode falls back to OFF when USDA has nothing', async () => {
  mockFetch((url) => url.includes('nal.usda.gov') ? json({ foods: [] }) : json({ status: 1, product: { product_name: 'Thing', ingredients_text: 'rice' } }));
  const p = await lookupBarcode('012345678905');
  assert.equal(p.dataSource, 'off');
});

test('lookupBarcode falls back to OFF when USDA is down', async () => {
  mockFetch((url) => url.includes('nal.usda.gov') ? json({}, 500) : json({ status: 1, product: { product_name: 'Thing', ingredients_text: 'rice' } }));
  const p = await lookupBarcode('012345678905');
  assert.equal(p.dataSource, 'off');
});

test('lookupBarcode: both down → 503 error; both empty → null', async () => {
  mockFetch(() => json({}, 500));
  await assert.rejects(lookupBarcode('012345678905'), (e) => e.status === 503);
  mockFetch((url) => url.includes('nal.usda.gov') ? json({ foods: [] }) : json({ status: 0 }));
  assert.equal(await lookupBarcode('012345678905'), null);
});

test('UPC-E codes expand to the UPC-A form USDA uses', async () => {
  const { expandUpcE, upcCheckDigit } = await import('../src/services/productSources.js');
  assert.equal(expandUpcE('04963406'), '049000006346'); // Coca-Cola 12 oz can
  assert.equal(expandUpcE('01234505'), '012000003455'); // last digit 0-2 pattern
  assert.equal(expandUpcE('04252614'), '042100005264'); // last digit 0-2 pattern
  assert.equal(expandUpcE('04963407'), null);           // wrong check digit → not UPC-E (maybe EAN-8)
  assert.equal(expandUpcE('96385074'), null);           // EAN-8 (number system 9)
  assert.equal(upcCheckDigit('03600029145'), '2');
});
