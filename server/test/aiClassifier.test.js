import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, parseVerdict, combineVerdicts, costOf, ingredientHash } from '../src/services/aiClassifier.js';

test('custom_id fits the Batch API format', () => {
  assert.match(ingredientHash('rice|salt'), /^[a-zA-Z0-9_-]{1,64}$/);
  assert.equal(ingredientHash('rice|salt'), ingredientHash('rice|salt'));
});

test('request forces the verdict tool and caches the system prompt', () => {
  const r = buildRequest({ id: 'k_1', ingredientsText: 'Sugar, natural flavor', category: 'Candy' });
  assert.equal(r.params.tool_choice.name, 'record_verdict');
  assert.equal(r.params.system[0].cache_control.type, 'ephemeral');
  assert.match(r.params.messages[0].content, /<ingredients>\nSugar, natural flavor\n<\/ingredients>/);
});

test('parseVerdict reads the tool call and rejects bad output', () => {
  const ok = { content: [{ type: 'tool_use', name: 'record_verdict', input: { verdict: 'possible_contamination', flagged: ['natural flavor'], reason: 'Flavor source not stated.' } }] };
  assert.equal(parseVerdict(ok).verdict, 'possible_contamination');
  assert.equal(parseVerdict({ content: [{ type: 'text', text: 'gluten free!' }] }), null);
  assert.equal(parseVerdict({ content: [{ type: 'tool_use', name: 'record_verdict', input: { verdict: 'safe' } }] }), null);
});

test('AI can only make the verdict more cautious', () => {
  assert.equal(combineVerdicts('gluten_free', 'possible_contamination'), 'possible_contamination');
  assert.equal(combineVerdicts('gluten', 'gluten_free'), 'gluten');
  assert.equal(combineVerdicts('possible_contamination', 'gluten_free'), 'possible_contamination');
  assert.equal(combineVerdicts('gluten_free', undefined), 'gluten_free');
});

test('cost uses batch prices', () => {
  assert.equal(costOf({ input_tokens: 1e6, output_tokens: 1e6 }), 0.30);
});
