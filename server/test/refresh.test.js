import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestRelease } from '../scripts/refresh.js';

test('finds the newest Branded Foods JSON release on the USDA download page', async () => {
  const html = `
    <a href="/fdc-datasets/FoodData_Central_branded_food_json_2026-04-24.zip">April 2026 (JSON)</a>
    <a href="/fdc-datasets/FoodData_Central_branded_food_csv_2026-10-29.zip">October 2026 (CSV)</a>
    <a href="/fdc-datasets/FoodData_Central_branded_food_json_2026-10-29.zip">October 2026 (JSON)</a>`;
  assert.deepEqual(await latestRelease(html), {
    date: '2026-10-29',
    url: 'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_json_2026-10-29.zip',
  });
});

test('no JSON release on the page → null', async () => {
  assert.equal(await latestRelease('<a href="x_csv_2026-10-29.zip">CSV</a>'), null);
});
