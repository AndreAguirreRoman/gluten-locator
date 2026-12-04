import mongoose from 'mongoose';

// "I saw product X at store Y" — the join between products and stores.
const sightingSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Store', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    price: { type: Number, min: 0 },
    note: { type: String, trim: true, maxlength: 200 },
    seenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

sightingSchema.index({ productId: 1, seenAt: -1 });
sightingSchema.index({ storeId: 1 });

export default mongoose.model('Sighting', sightingSchema);
