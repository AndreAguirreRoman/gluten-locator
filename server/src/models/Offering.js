import mongoose from 'mongoose';

// Something a bakery / restaurant / café makes that has no barcode or ingredient list,
// e.g. "GF cinnamon rolls at Sweet Tooth Bakery". Customers report it; others confirm or push back.
// These are NEVER shown as verified gluten-free — see services/offeringTrust.js.
export const CLAIMS = ['dedicated_gf', 'certified', 'menu_says', 'staff_said'];
export const CONCERNS = ['shared_equipment', 'reaction', 'not_available', 'other'];

const voteSchema = new mongoose.Schema(
  { userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, at: { type: Date, default: Date.now } },
  { _id: false }
);
const concernSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: CONCERNS, required: true },
    note: { type: String, trim: true, maxlength: 200 },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const offeringSchema = new mongoose.Schema(
  {
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    claim: { type: String, enum: CLAIMS, required: true },            // how the reporter knows
    sharedKitchen: { type: String, enum: ['yes', 'no', 'unknown'], default: 'unknown' },
    note: { type: String, trim: true, maxlength: 200 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    confirmations: { type: [voteSchema], default: [] },                 // one per user (embedded: always read with the item)
    concerns: { type: [concernSchema], default: [] },                   // one per user
  },
  { timestamps: true }
);

export default mongoose.model('Offering', offeringSchema);
