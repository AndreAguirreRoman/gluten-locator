import mongoose from 'mongoose';

// The four verdicts shown to the user, from most to least cautious.
export const GLUTEN_STATUSES = ['gluten', 'possible_contamination', 'unknown', 'gluten_free'];

const productSchema = new mongoose.Schema(
  {
    barcode: { type: String, required: true, unique: true, trim: true }, // UPC/EAN
    name: { type: String, required: true, trim: true },
    brand: { type: String, trim: true },
    ingredientsText: { type: String },          // raw text from the source
    ingredients: [{ type: String }],            // parsed list
    allergenWarnings: [{ type: String }],       // e.g. "may contain wheat"
    glutenStatus: { type: String, enum: GLUTEN_STATUSES, default: 'unknown', index: true },
    statusSource: { type: String, enum: ['rules', 'ai', 'user'], default: 'rules' },
    flaggedIngredients: [{ type: String }],     // ingredients that caused the verdict
    dataSource: { type: String, enum: ['usda', 'off', 'user'] },
    imageUrl: { type: String },
    lastChecked: { type: Date, default: Date.now }, // re-check after 30 days
  },
  { timestamps: true }
);

export default mongoose.model('Product', productSchema);
