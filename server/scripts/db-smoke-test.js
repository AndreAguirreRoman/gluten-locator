import 'dotenv/config';
// Writes one document to each collection, reads it back, then cleans up.
// Run: npm run db:test
import mongoose from 'mongoose';
import { connectDB } from '../src/db.js';
import { User, Product, Recipe, Store, Sighting } from '../src/models/index.js';

const TAG = `smoke-${Date.now()}`;

try {
  await connectDB();
  await Promise.all([User, Product, Recipe, Store, Sighting].map((m) => m.syncIndexes()));
  console.log('Indexes synced');

  const user = await User.create({ name: 'Smoke Test', email: `${TAG}@example.com`, passwordHash: 'x' });
  const product = await Product.create({ barcode: TAG, name: 'Test Rice Crackers', ingredients: ['brown rice', 'salt'], glutenStatus: 'gluten_free' });
  const recipe = await Recipe.create({ title: 'Test Rice Bowl', ingredients: [{ name: '1 cup rice', item: 'rice' }], source: 'seed' });
  const store = await Store.create({ name: `Test Store ${TAG}`, city: 'Provo', location: { coordinates: [-111.6585, 40.2338] } });
  await Sighting.create({ productId: product._id, storeId: store._id, userId: user._id, price: 3.49 });

  // Read back with a join: where can I buy this product?
  const [where] = await Sighting.aggregate([
    { $match: { productId: product._id } },
    { $lookup: { from: 'stores', localField: 'storeId', foreignField: '_id', as: 'store' } },
    { $unwind: '$store' },
    { $project: { _id: 0, store: '$store.name', price: 1 } },
  ]);
  console.log('Read back via $lookup:', where);

  const near = await Store.find({ location: { $near: { $geometry: { type: 'Point', coordinates: [-111.66, 40.23] }, $maxDistance: 5000 } } }).limit(1);
  console.log('Geo query found:', near[0]?.name);

  const byIngredient = await Recipe.countDocuments({ 'ingredients.item': 'rice', _id: recipe._id });
  console.log('Recipe ingredient query matched:', byIngredient);

  await Promise.all([
    Sighting.deleteMany({ productId: product._id }),
    Store.deleteOne({ _id: store._id }),
    Recipe.deleteOne({ _id: recipe._id }),
    Product.deleteOne({ _id: product._id }),
    User.deleteOne({ _id: user._id }),
  ]);
  console.log('Cleaned up. ✅ Database read/write works.');
} catch (err) {
  console.error('❌ Smoke test failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
