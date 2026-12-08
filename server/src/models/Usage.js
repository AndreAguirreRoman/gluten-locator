import mongoose from 'mongoose';

// Daily usage counters, e.g. "label:2026-12-07:<userId>" → 3. Documents delete themselves after 2 days (TTL index).
const usageSchema = new mongoose.Schema(
  {
    _id: { type: String },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);
usageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('Usage', usageSchema);
