// Deletes a product so it can be scanned "for the first time" again (handy for demos).
// Usage:
//   npm run product:reset -- --find salmas        list matching products (nothing is deleted)
//   npm run product:reset -- 123456789012          delete that barcode (only products added from a label photo)
//   npm run product:reset -- 123456789012 --force  also allow deleting a USDA / Open Food Facts product
//   npm run product:reset -- 123456789012 --clear-certification   keep the product, remove its certification (to redo it live)
//   npm run product:reset -- 123456789012 --blank   keep only the barcode: next scan shows Unknown + "Photograph the ingredient label"
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../src/db.js';
import { Product, Scan, Sighting } from '../src/models/index.js';
import { normalizeBarcode } from '../src/services/productSources.js';

const args = process.argv.slice(2);
const force = args.includes('--force');
const clearCert = args.includes('--clear-certification');
const blank = args.includes('--blank');
const find = args.includes('--find') ? args[args.indexOf('--find') + 1] : null;
const code = args.find((a) => /^\d{6,14}$/.test(a));

try {
  if (!find && !code) throw new Error('Give a barcode, or --find <name> to look one up.');
  await connectDB();

  if (find) {
    const rows = await Product.find({ name: { $regex: find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } })
      .select('barcode name brand glutenStatus dataSource certification').limit(20).lean();
    if (!rows.length) console.log(`No products match "${find}".`);
    for (const p of rows) console.log(`${p.barcode.padEnd(14)} ${p.dataSource?.padEnd(9) ?? ''} ${p.glutenStatus.padEnd(22)} ${p.certification?.mark ? `[certified: ${p.certification.mark}${p.certification.removedAt ? ', removed' : ''}] ` : ''}${p.name}${p.brand ? ` (${p.brand})` : ''}`);
  } else {
    const barcode = normalizeBarcode(code);
    const p = await Product.findOne({ barcode }).lean();
    if (!p) console.log(`No product with barcode ${barcode}.`);
    else if (blank) {
      // A blank, freshly-checked record: the API serves it from cache (so it doesn't refetch Open Food Facts),
      // the app shows the label-photo button, and the label route accepts a new photo for it.
      await Product.replaceOne({ _id: p._id }, {
        barcode, name: 'Unknown product', glutenStatus: 'unknown', statusSource: 'rules',
        reasons: ['No ingredient list yet. Photograph the label.'], flaggedIngredients: [], ingredients: [],
        dataSource: 'user', lastChecked: new Date(),
      });
      await Scan.deleteMany({ barcode });
      console.log(`Blanked ${barcode} (was "${p.name}"). Scan it and use "Photograph the ingredient label", then the certification photo.`);
    }
    else if (clearCert) {
      await Product.updateOne({ _id: p._id }, { $unset: { certification: 1 }, ...(p.glutenFreeClaim === 'certified' ? { $set: { glutenFreeClaim: 'labeled' } } : {}) });
      console.log(`Removed the certification from "${p.name}" (${barcode}). Reopen it in the app and the logo-photo button is back.`);
    }
    else if (p.dataSource !== 'user' && !force) {
      console.log(`"${p.name}" comes from ${p.dataSource}, not a label photo. Add --force if you really want to delete it.`);
    } else {
      await Product.deleteOne({ _id: p._id });
      const scans = await Scan.deleteMany({ barcode });
      const sightings = await Sighting.countDocuments({ productId: p._id });
      console.log(`Deleted "${p.name}" (${barcode}) and ${scans.deletedCount} scan-history entries.${sightings ? ` ${sightings} store sightings still point to it and will show it as missing; delete them in the app if needed.` : ''}`);
      console.log('Scan it again and it will come back as "not found", ready for a new label photo.');
    }
  }
} catch (err) {
  console.error('Reset failed:', err.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState) await mongoose.disconnect();
}
