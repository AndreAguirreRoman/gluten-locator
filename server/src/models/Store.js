import mongoose from 'mongoose';

const storeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }, // [longitude, latitude]
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reportCount: { type: Number, default: 0 }, // "this store is wrong/spam" flags
  },
  { timestamps: true }
);

storeSchema.index({ location: '2dsphere' });

export default mongoose.model('Store', storeSchema);
