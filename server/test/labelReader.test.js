import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLabel, judgeLabel, _setClient } from '../src/services/labelReader.js';

// Fake Anthropic client: returns the queued tool inputs in order.
function fake(...inputs) {
  const calls = [];
  _setClient({ messages: { create: async (params) => { calls.push(params); const input = inputs.shift(); return { content: [{ type: 'tool_use', name: params.tool_choice.name, input }] }; } } });
  return calls;
}
const label = (over = {}) => ({ readable: true, productName: 'Cookies', brand: 'Acme', ingredientsText: 'rice flour, sugar, butter', allergenStatements: [], glutenFreeClaim: 'none', ...over });

test('readLabel sends the image and normalizes the answer', async () => {
  const calls = fake({ ...label(), glutenFreeClaim: 'weird', allergenStatements: 'x' });
  const r = await readLabel('AAAA', 'image/png');
  assert.equal(calls[0].messages[0].content[0].source.media_type, 'image/png');
  assert.equal(r.glutenFreeClaim, 'none');
  assert.deepEqual(r.allergenStatements, []);
  assert.equal(r.readable, true);
});

test('unreadable labels are reported as unreadable', async () => {
  fake(label({ readable: true, ingredientsText: '' }));
  assert.equal((await readLabel('AAAA')).readable, false);
});

test('rules catch wheat even if the AI says gluten-free', async () => {
  fake({ verdict: 'gluten_free', flagged: [], reason: 'ok' });
  const v = await judgeLabel(label({ ingredientsText: 'wheat flour, sugar', glutenFreeClaim: 'labeled' }));
  assert.equal(v.glutenStatus, 'gluten');
  assert.ok(v.reasons.some((r) => /photo of the label/.test(r)));
});

test('AI can make a verdict stricter, with its reason first', async () => {
  fake({ verdict: 'possible_contamination', flagged: ['natural flavor'], reason: 'Flavor source unclear.' });
  const v = await judgeLabel(label({ ingredientsText: 'rice, sugar, natural flavor' }));
  assert.equal(v.glutenStatus, 'possible_contamination');
  assert.equal(v.statusSource, 'ai');
  assert.equal(v.reasons[0], 'Flavor source unclear.');
});

test('a "may contain wheat" statement on the package counts', async () => {
  fake({ verdict: 'gluten_free', flagged: [], reason: 'ok' });
  const v = await judgeLabel(label({ ingredientsText: 'almonds, salt', allergenStatements: ['May contain wheat.'] }));
  assert.equal(v.glutenStatus, 'possible_contamination');
});

test('Anthropic failures become a 502 the app can show', async () => {
  _setClient({ messages: { create: async () => { const e = new Error('invalid x-api-key'); e.status = 401; throw e; } } });
  const orig = console.error; console.error = () => {};
  await assert.rejects(readLabel('AAAA'), (e) => e.status === 502 && /unavailable/.test(e.message));
  console.error = orig;
});

test('certification: a real mark is accepted, a "gluten-free" text claim is not', async () => {
  const { readCertification } = await import('../src/services/labelReader.js');
  const answer = (input) => _setClient({ messages: { create: async (params) => {
    assert.equal(params.tool_choice.name, 'record_certification');
    assert.match(params.system, /NOT certification/);
    return { content: [{ type: 'tool_use', name: 'record_certification', input }] };
  } } });
  answer({ certified: true, mark: 'GFCO Certified Gluten-Free', textClaimOnly: false, barcodeDigits: '0 16000 27528 7' });
  const yes = await readCertification('x'.repeat(2000));
  assert.deepEqual(yes, { certified: true, mark: 'GFCO Certified Gluten-Free', textClaimOnly: false, barcodeDigits: '016000275287' });
  answer({ certified: 'yes', mark: '', textClaimOnly: true, barcodeDigits: '' });
  const no = await readCertification('x'.repeat(2000));
  assert.equal(no.certified, false); // only a literal true counts
  assert.equal(no.textClaimOnly, true);
});
