import mongoose from 'mongoose';

// The four verdicts shown to the user, from most to least cautious.
export const GLUTEN_STATUSES = ['gluten', 'possible_contamination', 'unknown', 'gluten_free'];

const productSchema = new mongoose.Schema(
  {
    barcode: { type: String, required: true, unique: true, trim: true }, // UPC/EAN
    name: { type: String, required: true, trim: true },
    brand: { type: String, trim: true },
    ingredientsText: { type: String },          // raw text from the source
    ingredients: { type: [String], default: undefined }, // not stored; the API re-parses ingredientsText
    allergenWarnings: { type: [String], default: undefined }, // e.g. "may contain wheat"
    glutenStatus: { type: String, enum: GLUTEN_STATUSES, default: 'unknown', index: true },
    statusSource: { type: String, enum: ['rules', 'ai', 'user'], default: 'rules' },
    flaggedIngredients: [{ type: String }],     // ingredients that caused the verdict
    reasons: [{ type: String }],                // human-readable explanation for the verdict
    category: { type: String },                 // USDA brandedFoodCategory
    ingredientId: { type: String },            // not stored by the bulk import (saves space)
    ai: {                                       // second opinion from the batch AI run
      verdict: { type: String, enum: ['gluten', 'possible_contamination', 'gluten_free', 'unknown'] },
      override: { type: String },               // set when aiOverrides.js changed the AI verdict
      flagged: [{ type: String }],
      reason: { type: String },
      model: { type: String },
      checkedAt: { type: Date },
    },
    dataSource: { type: String, enum: ['usda', 'usda_bulk', 'off', 'user'] },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // who added it from a label photo
    glutenFreeClaim: { type: String, enum: ['certified', 'labeled', 'none'] }, // what the package itself says
    certification: {                            // a third-party GF certification mark, confirmed from a package photo
      mark: { type: String },                   // e.g. "GFCO Certified Gluten-Free"
      verifiedAt: { type: Date },
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      ingredientFingerprint: { type: String },  // ingredient list at the time; a change means "needs a new photo"
      reports: [{ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: { type: Date }, _id: false }],
      removedAt: { type: Date },                // set when reported wrong (see services/certification.js)
    },
    imageUrl: { type: String },
    lastChecked: { type: Date, default: Date.now }, // re-check after 30 days
  },
  { timestamps: true }
);

export default mongoose.model('Product', productSchema);
