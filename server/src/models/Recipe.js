import mongoose from 'mongoose';

const ingredientSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // "2 cups cooked rice"
    item: { type: String, required: true, lowercase: true, trim: true }, // "rice" — used for matching
    quantity: { type: String, trim: true },
    optional: { type: Boolean, default: false },
  },
  { _id: false }
);

const recipeSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String },
    ingredients: { type: [ingredientSchema], validate: (v) => v.length > 0 },
    steps: [{ type: String }],
    prepMinutes: { type: Number, min: 0 },
    tags: [{ type: String, lowercase: true }],
    source: { type: String, enum: ['seed', 'user'], default: 'user' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    glutenCheck: {                                   // rules engine run over the ingredient list when saved
      status: { type: String, enum: ['gluten', 'possible_contamination', 'unknown', 'gluten_free'] },
      flagged: [{ type: String }],
    },
  },
  { timestamps: true }
);

// Multikey index so "recipes that use rice" is fast.
recipeSchema.index({ 'ingredients.item': 1 });
recipeSchema.index({ title: 'text', tags: 'text' });

export default mongoose.model('Recipe', recipeSchema);
