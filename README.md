# Gluten-Free Locator

An iPhone app (Expo) that answers three questions for people who eat gluten-free:

| | Question | Feature |
|---|---|---|
| 📷 | **Can I eat this?** | Scan a barcode → one of four verdicts (Gluten-Free · Possible Gluten Contamination · Contains Gluten · Unknown) with the flagged ingredients and the reasons behind it |
| 🏷️ | **Not in the database?** | Photograph the ingredient label → AI reads it, the product is checked and saved for everyone |
| 🎗️ | **Is it certified?** | Photograph a GFCO/NSF-style logo on a barcoded package → "Certified gluten-free" badge (expires after 12 months or if the ingredients change; two "wrong" reports remove it) |
| 🍳 | **What can I make with what I have?** | Enter what's in the kitchen → gluten-free recipes, *only what I have* (strict) or *close matches* (flexible). Starter recipes, TheMealDB recipes that pass our gluten checker, and user recipes |
| 🔎 | **Where can I get gluten-free cinnamon rolls?** | *Find food* searches what people reported (packaged products seen at stores + bakery/restaurant items), closest first |
| 🏪 | **Where is it sold?** | Add stores through Google Places search, report "I saw this product here", see stores on a list or map |
| 🥐 | **Bakeries & restaurants** | Customers report unpackaged gluten-free items (blue: *not verified*, can't be "certified"); others confirm or push back (shared fryer, reaction), which turns it orange |
| 🕘 | **What did I scan?** | Scan history on the Account tab, with a note when a verdict changed since |

CS 452 final project · Andre Aguirre. **📄 [Final report](FINAL_REPORT.md)** · Plan and scope changes: [PROJECT_PLAN.md](PROJECT_PLAN.md) · Security, scaling and costs: [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) · Hours: [hours.md](hours.md).

**Live API:** `https://gluten-locator-api.onrender.com` (free tier: the first request after 15 idle minutes takes ~1 minute).

---

## Architecture

```mermaid
flowchart LR
    subgraph Phone["iPhone (Expo Go)"]
        APP["React Native app<br/>Expo Router · camera · location · maps"]
    end
    subgraph Server["Node.js + Express API (Render)"]
        API["REST routes<br/>/auth /products /scans /recipes<br/>/stores /sightings /offerings /finds"]
        RULES["Gluten rules engine<br/>+ AI overrides"]
    end
    DB[("MongoDB Atlas<br/>products · users · scans · recipes<br/>stores · sightings · offerings · usages")]
    USDA["USDA FoodData Central"]
    OFF["Open Food Facts"]
    CLAUDE["Claude Haiku<br/>label & logo photos"]
    GP["Google Places<br/>store search"]
    BATCH["Offline (Mac): USDA bulk →<br/>Haiku Message Batches"]
    MEAL["Offline: TheMealDB import"]

    APP -- "HTTPS JSON + JWT" --> API
    API --> RULES
    API <--> DB
    API -- "barcode not in DB" --> USDA
    API -- "fallback" --> OFF
    API -- "photo" --> CLAUDE
    API -- "search" --> GP
    BATCH -. "153k verdicts; refreshed twice a year" .-> DB
    MEAL -. "gluten-free recipes only" .-> DB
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

### How the AI prompt was evaluated before spending money

1. **Dry run, no API calls:** the rules engine over all 433,947 products. Spot-checking products *named* "gluten-free" that the rules flagged cut false alarms from 103 to 38 (tamari, corn malt, rice breadcrumbs, banana flour…); the remaining 38 were real (wheat flour, barley malt, wheat starch).
2. **Test batch v1 (200 lists, stratified, with 30 known-gluten controls):** 28/30 controls agreed and no known-gluten product was called gluten-free, but Haiku over-flagged *modified food starch* and soy-sourced ingredients (≈20% of suspects marked "possible").
3. **Prompt v2** added U.S. labeling law (wheat must be declared; barley/rye need not) and named-source rules. Same 200 lists: false alarms gone, 0 missed gluten in 122 "gluten-free" verdicts reviewed by hand, cost **$0.012**.
4. **Full run:** 153,375 lists in 4 batches, **0 failures, $9.02**. Haiku confirmed 137k as gluten-free and added caution to ~15.8k (15.1k possible contamination, 619 gluten the rules missed).

The v1/v2 results are kept in `data/batch/v1` and `v2` (git-ignored).

### Keeping it current
`npm run refresh` (run weekly by cron) detects a new USDA release (~every 6 months), re-runs the rules, sends Haiku **only ingredient lists it hasn't seen** (verdicts are keyed by a hash of the list), and imports. Products last checked > 30 days ago are also re-checked live on their next scan.

---

## Data model (MongoDB)

```mermaid
erDiagram
    USER ||--o{ SCAN : "history"
    USER ||--o{ RECIPE : "creates"
    USER ||--o{ STORE : "adds"
    USER ||--o{ SIGHTING : "reports"
    USER ||--o{ OFFERING : "reports"
    PRODUCT ||--o{ SCAN : "scanned as"
    PRODUCT ||--o{ SIGHTING : "seen as"
    STORE ||--o{ SIGHTING : "carries"
    STORE ||--o{ OFFERING : "makes"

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
        string category
        string ingredientsText
        string glutenStatus "gluten | possible_contamination | unknown | gluten_free (indexed)"
        string statusSource "rules | ai | user"
        string[] flaggedIngredients
        string[] reasons
        string ingredientId "hash of the ingredient list (indexed)"
        object ai "verdict, flagged, reason, model"
        object certification "mark, verifiedAt, verifiedBy, ingredientFingerprint, reports[], removedAt"
        string dataSource "usda_bulk | usda | off | user"
        date lastChecked
    }
    SCAN {
        ObjectId _id
        ObjectId userId "index (userId, scannedAt)"
        ObjectId productId
        string barcode
        string name "copied at scan time"
        string glutenStatus "verdict shown then"
        date scannedAt
    }
    RECIPE {
        ObjectId _id
        string title "text index"
        object[] ingredients "embedded: item (multikey index), quantity, name, optional"
        string[] steps
        int prepMinutes
        string[] tags "text index"
        string source "seed | user | themealdb"
        string externalId "unique per source"
        string imageUrl
        object glutenCheck "rules engine result"
        ObjectId createdBy
    }
    STORE {
        ObjectId _id
        string name
        string address
        string city
        GeoJSON location "2dsphere index"
        string googlePlaceId "unique, sparse"
        int reportCount
        ObjectId createdBy
    }
    OFFERING {
        ObjectId _id
        ObjectId storeId "index"
        string name
        string claim "dedicated_gf | menu_says | staff_said"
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
    USAGE {
        string _id "e.g. label:2026-12-08:userId"
        int count
        date expiresAt "TTL index"
    }
```

**Interesting queries**
- **Scan:** `products.findOne({ barcode })` on a unique index.
- **What can I make:** an aggregation that prefilters with the multikey index on `ingredients.item`, then uses `$setIntersection` / `$setDifference` to compute matched and missing ingredients and ranks by the share you have (`server/src/services/recipeMatch.js`).
- **Where to buy:** `sightings` → `$group` latest report per store → `$lookup` into `stores`, sorted by distance from the phone.
- **Stores near me:** `$geoNear` on the 2dsphere index plus a `$lookup` count of sightings.
- **Find food:** one search over two sources — `sightings` grouped by (product, store) with a `$lookup` into `products` filtered by name and verdict, plus `offerings` by name — merged, then sorted by distance.
- **Scan history:** `scans` by `{ userId, scannedAt }`, with a `$lookup` for each product's *current* verdict so the app can say "verdict updated since you scanned it".
- **Daily quotas:** atomic `$inc` on a `usages` document per user per day; a TTL index deletes old counters.

Document size was trimmed to fit all 434k products in the 512 MB free Atlas tier: the API re-parses `ingredientsText` instead of storing a parsed array.

---

## API

| Method | Route | Auth | Purpose |
|---|---|:-:|---|
| POST | `/auth/register`, `/auth/login` | | Create account / log in → JWT |
| GET | `/auth/me` | ✔ | Current user |
| GET | `/products/:barcode` | | Scan lookup (DB → USDA → Open Food Facts) |
| GET | `/products/:barcode/stores?lat&lng` | | Where this product has been seen |
| POST | `/products/:barcode/certification` | ✔ | Photo of a certification logo → AI checks for a real third-party mark (and a matching barcode, if visible) → badge |
| POST | `/products/:barcode/certification/report` | ✔ | "This certification is wrong" (2 reports remove it) |
| POST | `/products/:barcode/label` | ✔ | Photo of the ingredient label → Claude reads it → rules + AI verdict → saved for everyone. Limited to 20 photos per user and 500 total per day (≈ $0.0005 each) |
| GET | `/scans?limit&before` | ✔ | My scan history (current verdict + verdict at scan time) |
| DELETE | `/scans/:id`, `/scans` | ✔ | Remove one entry / clear my history |
| GET | `/recipes?q&tag&mine` | | Browse / search recipes |
| GET | `/recipes/ingredients` | | Every ingredient used, for the picker |
| POST | `/recipes/match` | | `{ have: [...], mode: "strict" \| "flexible" }` |
| GET | `/recipes/:id` | | Recipe detail |
| POST / PUT / DELETE | `/recipes(/:id)` | ✔ | Add / edit / delete your recipe (rejected if it contains gluten) |
| GET | `/stores?lat&lng&q` | | Nearby stores |
| GET | `/stores/search?q&lat&lng&session` | | Stores already in the app + Google Places suggestions (closest first) |
| POST | `/stores/from-place` | ✔ | Create a store from a Google result (or return the existing one) |
| POST | `/stores` | ✔ | Add a store by hand at your current location (no duplicates within 150 m) |
| GET | `/finds?q&lat&lng` | | "Where can I get gluten-free X?" across sightings and bakery/restaurant items |
| GET | `/stores/:id` | | Store + gluten-free finds reported there |
| POST | `/sightings` | ✔ | "I saw this product at this store" |
| DELETE | `/sightings/:id` | ✔ | Remove your report |
| GET | `/offerings?storeId` | | Bakery/restaurant items at a store, most trusted first |
| POST | `/offerings` | ✔ | Report an unpackaged item (how you know + shared kitchen?) |
| POST | `/offerings/:id/confirm` | ✔ | "I had it, still gluten-free" |
| POST / DELETE | `/offerings/:id/concern` | ✔ | Push back (shared equipment, reaction, no longer sold) / undo |

---

## Running it

**Server (local)**
```bash
cd server
cp .env.example .env        # MONGODB_URI, JWT_SECRET, ANTHROPIC_API_KEY, GOOGLE_PLACES_API_KEY (USDA_API_KEY optional)
npm install
npm test                    # unit tests
npm run seed:recipes        # 21 starter gluten-free recipes
npm run import:recipes      # TheMealDB recipes that pass the gluten check (-- --dry-run to preview)
npm run smoke:api           # end-to-end check of the routes against the real DB
npm run dev                 # http://localhost:3000
```

**Server (deployed):** Render builds `server/` from `render.yaml` on every push to `main`. Secrets are set in the Render dashboard. Health check: `GET /health`.

**App**
```bash
cd app
npm install
npx expo start -c           # scan the QR code with the iPhone camera → opens in Expo Go
npx expo start -c --tunnel  # when the phone isn't on the same Wi-Fi as the Mac
```
`app/.env` sets `EXPO_PUBLIC_API_URL` (the Render URL). Without it, the app uses the server on the Mac. Expo Go on iPhone must be signed in to the same Expo account as the CLI (`npx expo login`).

**Product database**
```bash
cd server
npm run refresh             # check for a new USDA release and move a refresh forward one step
npm run refresh -- --status # where the current refresh is
# Manual steps (first build):
npm run batch:prepare       # rules over the USDA bulk file → data/batch/*.jsonl
npm run batch:submit -- ../data/batch/ai-queue.jsonl   # send unclear lists to Claude Haiku
npm run batch:collect       # download verdicts
npm run import              # load into MongoDB
npm run db:stats            # size and product count
```

---

*A helper, not medical advice. Always double-check the package.*
