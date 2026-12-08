# Gluten-Free Locator

An iPhone app (Expo) that answers three questions for people who eat gluten-free:

| | Question | Feature |
|---|---|---|
| 📷 | **Can I eat this?** | Scan a barcode → one of four verdicts (Gluten-Free · Possible Gluten Contamination · Contains Gluten · Unknown) with the ingredients and reasons behind it |
| 🍳 | **What can I make with what I have?** | Enter what's in the kitchen → gluten-free recipes, either *only what I have* (strict) or *close matches* (flexible) |
| 🏪 | **Where can I buy it?** | Report "I saw this product at this store" → others see the nearest stores that carry it, on a list or a map |
| 🥐 | **Bakeries & restaurants** | Customers report unpackaged gluten-free items (blue: *not verified*); others confirm or push back (shared fryer, reaction) which turns it orange |
| 🏷️ | **Not in the database?** | Photograph the ingredient label → AI reads it and the product is checked and saved |

CS 452 final project · Andre Aguirre. Plan and original design: [PROJECT_PLAN.md](PROJECT_PLAN.md), [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md).

---

## Architecture

```mermaid
flowchart LR
    subgraph Phone["iPhone (Expo Go)"]
        APP["React Native app<br/>Expo Router · camera · location · maps"]
    end
    subgraph Server["Node.js + Express API"]
        API["REST routes<br/>/auth /products /recipes /stores /sightings"]
        RULES["Gluten rules engine<br/>+ AI overrides"]
    end
    DB[("MongoDB Atlas<br/>products · recipes · stores<br/>sightings · users")]
    USDA["USDA FoodData Central"]
    OFF["Open Food Facts"]
    BATCH["Offline: Claude Haiku<br/>Message Batches"]

    APP -- "HTTPS JSON + JWT" --> API
    API --> RULES
    API <--> DB
    API -- "barcode not in DB" --> USDA
    API -- "fallback" --> OFF
    BATCH -. "153k verdicts, imported once" .-> DB
```

**No LLM call at scan time.** All 433,947 USDA branded products were classified ahead of time and stored in MongoDB, so a scan is a single indexed lookup.

### How the gluten verdicts were made

1. **Rules engine** (`server/src/services/glutenRules.js`) parses every ingredient list and flags wheat, barley, rye, malt, plain flour, pasta/noodles, etc., while ignoring look-alikes (buckwheat, maltodextrin, rice noodles, tamari…). Oats and "may contain wheat" warnings → *possible contamination*.
2. Lists the rules called gluten-free but that contain **hidden-gluten suspects** (natural flavors, yeast extract, brown rice syrup…) or come from risky categories were de-duplicated to **153,375 unique ingredient lists** and sent to **Claude Haiku** through the Message Batches API — total cost **$9.02** (prompt caching: 220M cached tokens).
3. **AI overrides** (`server/src/services/aiOverrides.js`) fix the few places the model was inconsistent: mustard / chickpea / soy flour are gluten-free; unqualified yeast extract is always *possible contamination* with one consistent reason.
4. The final verdict is the **more cautious** of rules vs. AI. The AI can only make a verdict stricter.

| Final verdict | Products |
|---|---:|
| Gluten-free | ~291,500 |
| Contains gluten | ~114,300 |
| Possible contamination | ~25,500 |
| Unknown | ~2,700 |

---

## Data model (MongoDB)

```mermaid
erDiagram
    USER ||--o{ RECIPE : "creates"
    USER ||--o{ STORE : "adds"
    USER ||--o{ SIGHTING : "reports"
    PRODUCT ||--o{ SIGHTING : "seen as"
    STORE ||--o{ SIGHTING : "carries"
    STORE ||--o{ OFFERING : "makes"
    USER ||--o{ OFFERING : "reports"

    USER {
        ObjectId _id
        string name
        string email "unique"
        string passwordHash "scrypt"
        string homeCity
    }
    PRODUCT {
        ObjectId _id
        string barcode "unique index"
        string name
        string brand
        string ingredientsText
        string glutenStatus "gluten | possible_contamination | unknown | gluten_free (indexed)"
        string statusSource "rules | ai | user"
        string[] flaggedIngredients
        string[] reasons
        object ai "verdict, reason, override (only when AI changed it)"
        string dataSource "usda_bulk | usda | off"
    }
    RECIPE {
        ObjectId _id
        string title "text index"
        object[] ingredients "embedded: item (multikey index), quantity, name, optional"
        string[] steps
        int prepMinutes
        string[] tags "text index"
        string source "seed | user"
        object glutenCheck "rules engine result"
        ObjectId createdBy
    }
    STORE {
        ObjectId _id
        string name
        string address
        string city
        GeoJSON location "2dsphere index"
        int reportCount
        ObjectId createdBy
    }
    OFFERING {
        ObjectId _id
        ObjectId storeId "index"
        string name
        string claim "dedicated_gf | certified | menu_says | staff_said"
        string sharedKitchen "yes | no | unknown"
        object[] confirmations "embedded: userId, at"
        object[] concerns "embedded: userId, kind, note, at"
        ObjectId createdBy
    }
    SIGHTING {
        ObjectId _id
        ObjectId productId "index (productId, seenAt)"
        ObjectId storeId "index"
        ObjectId userId
        float price
        string note
        date seenAt
    }
```

**Interesting queries**
- **Scan:** `products.findOne({ barcode })` on a unique index.
- **What can I make:** an aggregation that prefilters with the multikey index on `ingredients.item`, then uses `$setIntersection` / `$setDifference` to compute matched and missing ingredients and ranks by the share you have (`server/src/services/recipeMatch.js`).
- **Where to buy:** `sightings` → `$group` latest report per store → `$lookup` into `stores`, sorted by distance from the phone.
- **Stores near me:** `$geoNear` on the 2dsphere index plus a `$lookup` count of sightings.

Document size was trimmed to fit all 434k products in the 512 MB free Atlas tier: the API re-parses `ingredientsText` instead of storing a parsed array.

---

## API

| Method | Route | Auth | Purpose |
|---|---|:-:|---|
| POST | `/auth/register`, `/auth/login` | | Create account / log in → JWT |
| GET | `/auth/me` | ✔ | Current user |
| GET | `/products/:barcode` | | Scan lookup (DB → USDA → Open Food Facts) |
| GET | `/products/:barcode/stores?lat&lng` | | Where this product has been seen |
| POST | `/products/:barcode/label` | ✔ | Photo of the ingredient label → Claude reads it → rules + AI verdict → saved for everyone. Limited to 20 photos per user and 500 total per day (≈ $0.0005 each) |
| GET | `/recipes?q&tag&mine` | | Browse / search recipes |
| GET | `/recipes/ingredients` | | Every ingredient used, for the picker |
| POST | `/recipes/match` | | `{ have: [...], mode: "strict" \| "flexible" }` |
| GET | `/recipes/:id` | | Recipe detail |
| POST / PUT / DELETE | `/recipes(/:id)` | ✔ | Add / edit / delete your recipe (rejected if it contains gluten) |
| GET | `/stores?lat&lng&q` | | Nearby stores |
| POST | `/stores` | ✔ | Add a store at your current location (no duplicates within 150 m) |
| GET | `/stores/:id` | | Store + gluten-free finds reported there |
| POST | `/sightings` | ✔ | "I saw this product at this store" |
| DELETE | `/sightings/:id` | ✔ | Remove your report |
| GET | `/offerings?storeId` | | Bakery/restaurant items at a store, most trusted first |
| POST | `/offerings` | ✔ | Report an unpackaged item (how you know + shared kitchen?) |
| POST | `/offerings/:id/confirm` | ✔ | "I had it, still gluten-free" |
| POST / DELETE | `/offerings/:id/concern` | ✔ | Push back (shared equipment, reaction, no longer sold) / undo |

---

## Running it

**Server**
```bash
cd server
cp .env.example .env        # MONGODB_URI, JWT_SECRET (any long random string)
npm install
npm test                    # unit tests
npm run seed:recipes        # 20 starter gluten-free recipes
npm run smoke:api           # end-to-end check of every route against the real DB
npm run dev                 # http://localhost:3000
```

**App** (phone and Mac on the same Wi-Fi)
```bash
cd app
npm install
npx expo start              # scan the QR code with the iPhone camera → opens in Expo Go
```
The app finds the API on the Mac automatically; set `EXPO_PUBLIC_API_URL` in `app/.env` to use a deployed server.

**Rebuilding the product database** (only needed once)
```bash
cd server
npm run batch:prepare       # rules over the USDA bulk file → data/batch/*.jsonl
npm run batch:submit        # send unclear lists to Claude Haiku (Message Batches)
npm run batch:collect       # download verdicts
npm run batch:overrides     # preview the deterministic fixes
npm run import -- --fresh   # load into MongoDB
```

---

*A helper, not medical advice. Always double-check the package.*
