# Gluten-Free Locator — Project Plan

**CS 452 Final Project · Andre Aguirre** · *updated Dec 8, 2026 to match what was built*

> An iPhone app that helps people who eat gluten-free answer three questions fast:
> **"Can I eat this?"**, **"What can I make with what I have?"**, and **"Where can I get it?"**

---

## 1. Purpose & Goals

### Why
My wife has Hashimoto's disease and has to avoid gluten. She constantly has to find replacements for her food: reading every label in the store aisle, figuring out a snack from what's in the pantry, or remembering which store carried those gluten-free cinnamon rolls. Gluten-Free Locator solves these problems.

### What it does (as built)

| Feature | What the user does | What happens |
|---|---|---|
| 📷 **Scan** | Points the camera at a barcode (or types it) | One of **four verdicts** — *Gluten-Free · Possible Gluten Contamination · Contains Gluten · Unknown* — with the flagged ingredients highlighted and the reasons |
| 🏷️ **Label photo** | Product not found? Photographs the ingredient list | AI reads the label, the same checks run, and the product is saved for everyone |
| 🎗️ **Certification** | Photographs a GFCO/NSF-style logo on a barcoded package | A "Certified gluten-free" badge (expires after 12 months or if ingredients change; "report wrong" removes it) |
| 🍳 **Recipes** | Enters what's in the kitchen | Gluten-free recipes: *only what I have* (strict) or *close matches* (flexible). Starter recipes + TheMealDB recipes that pass our gluten checker + user-added |
| 🔎 **Find food** | Searches "cinnamon rolls" | Nearby stores where people reported gluten-free cinnamon rolls: packaged products *and* bakery/restaurant items |
| 🏪 **Stores** | Searches Google Places for the store, or adds it by hand | Collaborative map: "I saw this product here", bakery items with confirmations and concerns |
| 🕘 **History** | Scans while logged in | Recent scans on the Account tab; shows if a verdict changed since |

### Goals for the class — met
- **Read & write data** in MongoDB across 8 related collections (users, products, scans, recipes, stores, sightings, offerings, usages) with unique, geospatial, multikey, text and TTL indexes and several aggregation pipelines (`$geoNear`, `$lookup`, `$group`, `$setIntersection`).
- **Use AI:** Claude Haiku classified 153,375 ingredient lists offline (Message Batches, $9.02), reads label and logo photos live, and the prompt was evaluated on two 200-item test batches before the full run.
- **Ship a working app** on my iPhone through Expo Go, with the API deployed on Render.

---

## 2. Scope changes from the original plan (and why)

| Original plan (Nov 19) | Built (Dec 8) | Why |
|---|---|---|
| 3 verdicts | **4 verdicts** (added *Possible Contamination*) | Cross-contact and "may contain" warnings matter for celiac; it's the app's differentiator |
| LLM checks each product at scan time | **Precomputed** with Claude Haiku Message Batches; LLM live only for photos | Scans are instant and free; $9 once instead of paying per scan |
| Open Food Facts first | **USDA bulk file** first, OFF fallback | USDA has official ingredient lists for 434k U.S. products |
| AI-generated recipes from a pantry | **Database recipes** (seeds + TheMealDB filtered by our checker + user recipes); pantry **cut** | Safer than generated recipes; the pantry wasn't in the pitch and the schedule was tight |
| Local model on my GPU | Claude Haiku | Days of compute and setup vs. one hour and $9 |
| Add a store by hand at my location | **Google Places search** first, manual fallback with auto-filled address | Faster and fewer duplicates; Apple Maps search needs a paid developer account |
| — | Bakery/restaurant **offerings**, **Find food** search, **scan history**, **certification photos**, **UPC-E** support, **automated twice-a-year refresh** | Came up while testing with real products and thinking about how my wife would actually use it |

---

## 3. Data model

Full ERD and indexes: [README → Data model](README.md#data-model-mongodb).

```mermaid
erDiagram
    USER ||--o{ SCAN : "history"
    USER ||--o{ RECIPE : "creates"
    USER ||--o{ SIGHTING : "reports"
    USER ||--o{ OFFERING : "reports"
    USER ||--o{ STORE : "adds"
    PRODUCT ||--o{ SCAN : "scanned as"
    PRODUCT ||--o{ SIGHTING : "seen as"
    STORE ||--o{ SIGHTING : "carries"
    STORE ||--o{ OFFERING : "makes"
```

---

## 4. Schedule

~1.5–5 hours per working day. Hours are tracked in [`hours.md`](hours.md).

**Original plan (Nov 19):** Nov 19–25 server, data and scanner; Nov 29–Dec 5 auth, pantry, AI, recipes, stores; Dec 6–10 testing, polish, docs, demo.

**What actually happened (revised Dec 3 after falling behind):**

| Date | Done |
|---|---|
| Nov 18–19 | Idea, research (Open Food Facts, Expo Go), design docs, repo |
| Nov 23, 26 | Explored product data and AI model options |
| Dec 2 | Research (BYU grant) |
| **Dec 3** | Revised plan and scope · Atlas + Express + models · barcode lookup (USDA → OFF → cache) · gluten rules engine + tests · USDA bulk analysis (433,947 products) · Haiku batch pipeline, two prompt test batches, full batch submitted · Expo app with scanner and verdict screen |
| Dec 4–7 | Batch results collected and imported (153,375 verdicts, $9.02) · auth, recipes, stores, sightings, bakery items, label photos |
| **Dec 8** | iPhone testing and fixes · Google Places store search · UPC-E barcodes · TheMealDB recipe import · scan history · **deployed the API on Render** · Find food search · certification photos with expiry and reports · automated USDA refresh · docs updated |
| Dec 9 | Campus test (hotspot / tunnel) · grocery-store test with my wife · bug fixes |
| Dec 10 | README screenshots · demo video · submit |

---

## Tech Stack Summary
- **App:** React Native (Expo SDK 58, Expo Router) in Expo Go — `expo-camera`, `expo-location`, `expo-image-picker`, `react-native-maps`
- **API:** Node.js 22, Express 5, Mongoose, JWT (scrypt passwords), hosted on **Render**
- **Database:** MongoDB Atlas (M0)
- **External:** USDA FoodData Central, Open Food Facts, Claude Haiku 5.5 (Anthropic API, Message Batches), Google Places API (New), TheMealDB
