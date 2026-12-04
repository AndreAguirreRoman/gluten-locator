// Live check without the app: npm run lookup -- 016000275287
import 'dotenv/config';
import { lookupBarcode } from '../src/services/productSources.js';
import { classifyIngredients } from '../src/services/glutenRules.js';

const codes = process.argv.slice(2);
if (!codes.length) { console.log('Usage: npm run lookup -- <barcode> [barcode...]'); process.exit(1); }
for (const code of codes) {
  const p = await lookupBarcode(code.padStart(12, '0'));
  if (!p) { console.log(`\n${code}: not found`); continue; }
  const v = classifyIngredients(p);
  console.log(`\n${code}: ${p.name} (${p.brand ?? 'no brand'}) [${p.dataSource}]`);
  console.log(`  → ${v.glutenStatus.toUpperCase()}  ${v.reasons.join(' | ')}`);
}
