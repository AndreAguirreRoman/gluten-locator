// Seeds naturally gluten-free starter recipes (source: 'seed'). Safe to re-run: upserts by title.
// Usage: npm run seed:recipes
import 'dotenv/config';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import { connectDB } from '../src/db.js';
import { Recipe } from '../src/models/index.js';
import { readRecipe } from '../src/routes/recipes.js';
import { checkRecipeGluten } from '../src/services/recipeMatch.js';

// [quantity, item, optional?, label?]. Items are plain nouns so "what I have" matching works ("rice", "egg", "black bean").
// Anything that is often made with wheat is written as its gluten-free version (tamari, GF broth, corn tortillas).
export const SEED_RECIPES = [
  {
    title: 'Fried Rice with Egg',
    description: 'Fast way to use leftover rice.',
    prepMinutes: 15, tags: ['dinner', 'quick'],
    ingredients: [['3 cups', 'cooked rice'], ['2', 'eggs'], ['1 cup', 'frozen peas'], ['2', 'green onions'], ['2 tbsp', 'tamari', false, 'tamari (gluten-free soy sauce)'], ['1 tbsp', 'vegetable oil']],
    steps: ['Heat the oil in a large pan over medium-high heat.', 'Scramble the eggs, then push them to the side.', 'Add the rice and peas; stir-fry 4–5 minutes until hot.', 'Stir in the tamari and sliced green onions.'],
  },
  {
    title: 'Black Bean Quesadillas',
    description: 'Crispy corn-tortilla quesadillas.',
    prepMinutes: 15, tags: ['lunch', 'quick', 'vegetarian'],
    ingredients: [['8', 'corn tortillas'], ['1 can', 'black beans'], ['1 1/2 cups', 'shredded cheese'], ['1/2 cup', 'salsa'], ['1', 'avocado', true]],
    steps: ['Drain and lightly mash the beans.', 'Spread beans and cheese on 4 tortillas; top with the other 4.', 'Cook in a dry pan 3 minutes per side until the cheese melts.', 'Serve with salsa and sliced avocado.'],
  },
  {
    title: 'Sheet-Pan Chicken and Potatoes',
    description: 'One pan, almost no cleanup.',
    prepMinutes: 45, tags: ['dinner'],
    ingredients: [['1 1/2 lb', 'chicken', false, 'chicken thighs'], ['1 1/2 lb', 'potatoes'], ['2', 'carrots'], ['3 tbsp', 'olive oil'], ['1 tsp', 'garlic powder'], ['1 tsp', 'paprika'], ['1 tsp', 'salt']],
    steps: ['Heat the oven to 425°F (220°C).', 'Cut potatoes and carrots into chunks; toss with half the oil and spices.', 'Rub the chicken with the rest of the oil and spices; place on the pan.', 'Roast 35–40 minutes until the chicken reaches 165°F.'],
  },
  {
    title: 'Banana Peanut Butter Smoothie',
    description: 'Breakfast in a glass.',
    prepMinutes: 5, tags: ['breakfast', 'snack', 'quick'],
    ingredients: [['1', 'frozen banana'], ['2 tbsp', 'peanut butter'], ['1 cup', 'milk'], ['1 tsp', 'honey', true], ['1/2 cup', 'ice', true]],
    steps: ['Blend everything until smooth.'],
  },
  {
    title: 'Veggie Omelet',
    description: 'Use whatever vegetables are in the fridge.',
    prepMinutes: 10, tags: ['breakfast', 'quick', 'vegetarian'],
    ingredients: [['3', 'eggs'], ['1/4 cup', 'bell pepper'], ['1/4 cup', 'onion'], ['1 handful', 'spinach'], ['1/4 cup', 'shredded cheese', true], ['1 tsp', 'butter']],
    steps: ['Whisk the eggs with a pinch of salt.', 'Soften the pepper and onion in butter, add spinach until wilted.', 'Pour in the eggs; cook until almost set, add cheese, fold.'],
  },
  {
    title: 'Chicken Tacos',
    description: 'Weeknight tacos on corn tortillas.',
    prepMinutes: 25, tags: ['dinner'],
    ingredients: [['1 lb', 'chicken', false, 'chicken breast'], ['8', 'corn tortillas'], ['1 tsp', 'chili powder'], ['1 tsp', 'cumin'], ['1', 'lime'], ['1 cup', 'lettuce'], ['1/2 cup', 'salsa'], ['1/4 cup', 'cilantro', true]],
    steps: ['Season the chicken with chili powder, cumin and salt.', 'Cook in a hot pan 6–7 minutes per side; rest, then slice.', 'Warm the tortillas; fill with chicken, lettuce, salsa, cilantro and lime.'],
    note: 'Check that the chili powder and salsa are labeled gluten-free.',
  },
  {
    title: 'Potato and Egg Hash',
    description: 'Crispy potatoes with fried eggs on top.',
    prepMinutes: 30, tags: ['breakfast', 'dinner', 'vegetarian'],
    ingredients: [['2', 'potatoes'], ['1', 'onion'], ['1', 'bell pepper'], ['4', 'eggs'], ['2 tbsp', 'olive oil'], ['1/2 tsp', 'paprika']],
    steps: ['Dice the potatoes small; cook in oil 12–15 minutes until crisp.', 'Add onion, pepper and paprika; cook 5 more minutes.', 'Make 4 wells, crack in the eggs, cover until the whites set.'],
  },
  {
    title: 'Greek Yogurt Parfait',
    description: 'Yogurt, fruit and nuts — no granola needed.',
    prepMinutes: 5, tags: ['breakfast', 'snack', 'quick', 'vegetarian'],
    ingredients: [['1 cup', 'yogurt', false, 'Greek yogurt'], ['1/2 cup', 'berries'], ['2 tbsp', 'almonds'], ['1 tsp', 'honey']],
    steps: ['Layer yogurt, berries and chopped almonds in a glass; drizzle with honey.'],
  },
  {
    title: 'Beef and Broccoli Rice Bowl',
    description: 'Takeout-style, made gluten-free with tamari.',
    prepMinutes: 25, tags: ['dinner'],
    ingredients: [['1 lb', 'beef', false, 'flank steak'], ['3 cups', 'broccoli'], ['3 tbsp', 'tamari', false, 'tamari (gluten-free soy sauce)'], ['1 tbsp', 'brown sugar'], ['2 cloves', 'garlic'], ['1 tbsp', 'cornstarch'], ['3 cups', 'cooked rice'], ['1 tbsp', 'vegetable oil']],
    steps: ['Slice the steak thin; toss with cornstarch.', 'Whisk tamari, brown sugar, minced garlic and 1/4 cup water.', 'Sear the steak in oil; remove. Stir-fry broccoli 3 minutes.', 'Add the steak and sauce back; simmer 1 minute. Serve over rice.'],
  },
  {
    title: 'Caprese Salad',
    description: 'Tomato, mozzarella and basil.',
    prepMinutes: 10, tags: ['lunch', 'quick', 'vegetarian'],
    ingredients: [['3', 'tomatoes'], ['8 oz', 'fresh mozzarella'], ['1 handful', 'basil'], ['2 tbsp', 'olive oil'], ['1 tbsp', 'balsamic vinegar', true]],
    steps: ['Slice the tomatoes and mozzarella; alternate on a plate with basil.', 'Drizzle with olive oil (and balsamic); season with salt and pepper.'],
  },
  {
    title: 'Baked Salmon with Rice',
    description: 'Lemon-garlic salmon in 20 minutes.',
    prepMinutes: 20, tags: ['dinner', 'quick'],
    ingredients: [['2', 'salmon', false, 'salmon fillets'], ['1', 'lemon'], ['2 cloves', 'garlic'], ['1 tbsp', 'olive oil'], ['2 cups', 'cooked rice'], ['1 cup', 'green beans', true]],
    steps: ['Heat the oven to 400°F (200°C).', 'Top the salmon with oil, minced garlic, lemon slices, salt and pepper.', 'Bake 12–15 minutes. Serve with rice and steamed green beans.'],
  },
  {
    title: 'Loaded Baked Potatoes',
    description: 'A full meal in a potato.',
    prepMinutes: 60, tags: ['dinner', 'vegetarian'],
    ingredients: [['4', 'potatoes', false, 'russet potatoes'], ['1 cup', 'shredded cheese'], ['1/2 cup', 'sour cream'], ['2', 'green onions'], ['1 cup', 'broccoli', true], ['4 slices', 'bacon', true]],
    steps: ['Bake the potatoes at 400°F (200°C) for 50–60 minutes.', 'Split open and top with cheese, sour cream, green onions, broccoli or bacon.'],
    note: 'Most bacon is gluten-free, but check the label.',
  },
  {
    title: 'Chicken and Rice Soup',
    description: 'Comfort soup with rice instead of noodles.',
    prepMinutes: 40, tags: ['dinner', 'soup'],
    ingredients: [['1 lb', 'chicken', false, 'chicken breast'], ['6 cups', 'chicken broth', false, 'gluten-free chicken broth'], ['3/4 cup', 'rice'], ['2', 'carrots'], ['2 stalks', 'celery'], ['1', 'onion'], ['1 tsp', 'thyme', true]],
    steps: ['Simmer broth with diced carrot, celery, onion and the whole chicken breast 20 minutes.', 'Remove the chicken and shred it.', 'Add the rice; simmer 15 minutes, then return the chicken.'],
    note: 'Many broths contain wheat or yeast extract — buy one labeled gluten-free.',
  },
  {
    title: 'Apple Slices with Peanut Butter',
    description: 'The 2-minute snack.',
    prepMinutes: 2, tags: ['snack', 'quick', 'vegetarian'],
    ingredients: [['1', 'apple'], ['2 tbsp', 'peanut butter'], ['1 tbsp', 'chocolate chips', true]],
    steps: ['Slice the apple and dip in peanut butter.'],
  },
  {
    title: 'Corn Tortilla Chips and Guacamole',
    description: 'Homemade chips baked from corn tortillas.',
    prepMinutes: 20, tags: ['snack', 'vegetarian'],
    ingredients: [['6', 'corn tortillas'], ['2', 'avocados'], ['1', 'lime'], ['1/4', 'onion'], ['1', 'tomato'], ['1 tbsp', 'olive oil'], ['1/4 cup', 'cilantro', true]],
    steps: ['Cut tortillas into wedges, brush with oil, salt, bake at 375°F (190°C) 10–12 minutes.', 'Mash avocados with lime, diced onion, tomato, cilantro and salt.'],
  },
  {
    title: 'Shrimp Stir-Fry with Rice Noodles',
    description: 'Rice noodles, shrimp and crunchy vegetables.',
    prepMinutes: 25, tags: ['dinner'],
    ingredients: [['8 oz', 'rice noodles'], ['1 lb', 'shrimp'], ['1', 'bell pepper'], ['1 cup', 'snap peas'], ['3 tbsp', 'tamari', false, 'tamari (gluten-free soy sauce)'], ['1 tbsp', 'honey'], ['2 cloves', 'garlic'], ['1 tbsp', 'vegetable oil']],
    steps: ['Soak or boil the rice noodles per the package; drain.', 'Stir-fry the shrimp in oil 2–3 minutes; remove.', 'Stir-fry pepper, snap peas and garlic 3 minutes.', 'Add noodles, shrimp, tamari and honey; toss 1 minute.'],
  },
  {
    title: 'Turkey Lettuce Wraps',
    description: 'Light lunch, no bread.',
    prepMinutes: 15, tags: ['lunch', 'quick'],
    ingredients: [['1 lb', 'ground turkey'], ['1 head', 'lettuce', false, 'butter lettuce'], ['1', 'carrot'], ['2 tbsp', 'tamari', false, 'tamari (gluten-free soy sauce)'], ['1 tsp', 'ginger'], ['2', 'green onions']],
    steps: ['Brown the turkey with ginger; stir in tamari and grated carrot.', 'Spoon into lettuce leaves and top with green onions.'],
  },
  {
    title: 'Flourless Peanut Butter Cookies',
    description: 'Three ingredients, naturally gluten-free.',
    prepMinutes: 20, tags: ['dessert', 'snack', 'vegetarian'],
    ingredients: [['1 cup', 'peanut butter'], ['1 cup', 'sugar'], ['1', 'egg'], ['1/2 cup', 'chocolate chips', true]],
    steps: ['Heat the oven to 350°F (175°C).', 'Mix peanut butter, sugar and egg (and chips).', 'Roll into 1-inch balls, press with a fork, bake 10 minutes. Cool on the pan.'],
  },
  {
    title: 'Rice Pudding',
    description: 'Creamy stovetop dessert.',
    prepMinutes: 35, tags: ['dessert', 'vegetarian'],
    ingredients: [['1/2 cup', 'rice'], ['3 cups', 'milk'], ['1/3 cup', 'sugar'], ['1 tsp', 'vanilla'], ['1/2 tsp', 'cinnamon'], ['1/4 cup', 'raisins', true]],
    steps: ['Simmer rice, milk and sugar on low, stirring often, 30 minutes until thick.', 'Stir in vanilla and cinnamon (and raisins).'],
  },
  {
    title: 'Bean and Cheese Nachos',
    description: 'Quick nachos on corn chips.',
    prepMinutes: 15, tags: ['snack', 'dinner', 'vegetarian'],
    ingredients: [['1 bag', 'tortilla chips'], ['1 can', 'black beans'], ['2 cups', 'shredded cheese'], ['1/2 cup', 'salsa'], ['1', 'jalapeno', true], ['1/2 cup', 'sour cream', true]],
    steps: ['Spread chips on a sheet pan; top with beans and cheese.', 'Bake at 400°F (200°C) 6–8 minutes until melted.', 'Top with salsa, jalapeño and sour cream.'],
    note: 'Choose chips made only from corn, and check the label for "may contain wheat".',
  },
];

/** Turns the compact seed format into the shape POST /recipes accepts. */
export function seedToBody(r) {
  return {
    ...r,
    description: r.note ? `${r.description} ${r.note}` : r.description,
    ingredients: r.ingredients.map(([quantity, item, optional, label]) => ({ quantity, item, optional: Boolean(optional), name: `${quantity} ${label ?? item}` })),
  };
}

// Only touch the database when run directly (the test file imports SEED_RECIPES).
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await connectDB();
    await Recipe.syncIndexes();
    let n = 0;
    for (const r of SEED_RECIPES) {
      const data = readRecipe(seedToBody(r));
      const glutenCheck = checkRecipeGluten(data.ingredients);
      if (glutenCheck.status === 'gluten') throw new Error(`Seed recipe "${r.title}" failed the gluten check: ${glutenCheck.flagged}`);
      await Recipe.updateOne({ title: data.title, source: 'seed' }, { $set: { ...data, glutenCheck, source: 'seed' } }, { upsert: true });
      n++;
    }
    console.log(`Seeded ${n} recipes.`);
  } catch (err) {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
