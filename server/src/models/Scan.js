import mongoose from 'mongoose';

// One row per product a logged-in user scanned: the user's scan history.
// Kept in its own collection (not inside the user document) so it can grow without bloating users.
const scanSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, // missing when the barcode wasn't found
    barcode: { type: String, required: true },
    name: { type: String },          // copied at scan time so history still reads well if the product changes
    brand: { type: String },
    glutenStatus: { type: String, enum: ['gluten', 'possible_contamination', 'unknown', 'gluten_free'] }, // verdict shown then
    scannedAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

scanSchema.index({ userId: 1, scannedAt: -1 });
scanSchema.index({ userId: 1, barcode: 1 });

export default mongoose.model('Scan', scanSchema);
