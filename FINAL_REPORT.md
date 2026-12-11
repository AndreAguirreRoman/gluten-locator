

https://github.com/user-attachments/assets/5e5f66bf-4e29-4506-ae97-97b90f690448

# Gluten-Free Locator — Final Report

**CS 452 Final Project · Andre Aguirre**
Repo: https://github.com/AndreAguirreRoman/gluten-locator · Live API: https://gluten-locator-api.onrender.com/health

---

## Project summary

Gluten-Free Locator is a mobile app (Expo + Node.js + MongoDB) that tells you whether a packaged food is safe for a gluten-free diet by scanning its barcode, suggests gluten-free recipes from what you have at home, and lets people share where they found gluten-free food (like GF cinnamon rolls) so others can find it. Using all 433,947 U.S. branded products from USDA a database was created were items were filtered by a rules engine to find Gluten-Products. Products that needed a second round of verification were processed by Claude Haiku. A simple scan is a database lookup to provide information whether a product is gluten-free or not.


---

## Diagrams

### Architecture
```mermaid
flowchart LR
    APP["📱 iPhone app<br/>(Expo Go)"] -- "HTTPS + JWT" --> API["Node.js + Express API<br/>(Render)"]
    API <--> DB[("MongoDB Atlas")]
    API -- "barcode not in DB" --> USDA["USDA / Open Food Facts"]
    API -- "label & logo photos" --> AI["Claude Haiku"]
    API -- "store search" --> GP["Google Places"]
    BATCH["Offline batch:<br/>USDA bulk file → rules → Claude Haiku"] -. "434k verdicts" .-> DB
```

### What happens when you scan
```mermaid
sequenceDiagram
    participant P as 📱 Phone
    participant A as API
    participant D as MongoDB
    P->>A: GET /products/:barcode
    A->>D: findOne({ barcode })  (unique index)
    D-->>A: product + precomputed verdict
    A-->>P: Gluten-Free / Possible Contamination / Contains Gluten / Unknown + reasons
```

### Data model
```mermaid
erDiagram
    USER ||--o{ SCAN : "history"
    USER ||--o{ RECIPE : "creates"
    USER ||--o{ SIGHTING : "reports"
    USER ||--o{ OFFERING : "reports"
    PRODUCT ||--o{ SCAN : "scanned as"
    PRODUCT ||--o{ SIGHTING : "seen as"
    STORE ||--o{ SIGHTING : "carries"
    STORE ||--o{ OFFERING : "makes"
```
Full ERD with fields and indexes: [README → Data model](README.md#data-model-mongodb). Security and scaling diagrams: [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md).

---

## Demo video

[Click to see the video](/project.mp4)

<video src="project.mp4" controls width="320"></video>



---

## What did I learn?

1. **Filter instead of calling AI live.** My first was to call an LLM every time I did a scan, once the product was processed it would be added to the database. Instead, I used a filter for the products that have gluten, so classifying all 434k products once with Claude Batch API cost a $9.02 total, and now scans are instant, free, and keep working even if the models are down.
2. **Do tests before full run.** A 200-item test batch with known-gluten "controls" showed my first prompt was too jumpy about ingredients like modified food starch. Fixing the prompt (U.S. labeling law: wheat must be declared, barley doesn't have to be) and re-testing for $0.01 saved a bad $9 run, and potentially multiple bad runs.
3. **In a safety app, the cautious answer wins.** The rules and the AI can disagree, so the app always shows the more cautious verdict, never calls a product gluten-free without an ingredient list, and never lets community reports or certification photos override a flagged ingredient.
4. **Indexes matter.** The right indexes made searching 434k products instant, and keeping documents small let it all fit in MongoDB's free plan.
5. **Collaboration matters**. Some of the ideas I implemented on the app came from collaboration. Talking through the program and presenting it helped me realize potential errors. Feedback was essential to build a better program.

---

## Does the project integrate with AI?

Yes, in two ways:

- **Asynchronous classification.** The rules engine flags obvious gluten (wheat, barley, malt). Products the rules call gluten-free but that contain "hidden gluten" suspects (natural flavors, yeast extract, brown rice syrup) were de-duplicated to 153,375 ingredient lists and sent to Haiku with a fixed JSON output.
Total cost $9.02. A refresh script re-runs this twice a year and only sends lists the AI hasn't seen, so the pricing to re-classify new products might be even lower. These classification is Asynchronous and results come usually within 1 hour but in my experience it was usually within 5 minutes.
- **Live photo reading (Claude Haiku vision).** If a barcode isn't in the database, a photograph of the ingredient label is sent to Claude to process it. You can also photograph a "Certified Gluten-Free" logo to add a certification badge if the logo is missing, the certification is rejected. The user can only process 20 pictures per day to limit costs.
---

## How did I use AI to build the project?

I used Claude as a pair programmer. It helped me revise my plan for missing pieces, setting up the Express server, write the gluten rules engine and its tests, and the designed of the pipeline, I ran the batch pipeline. It helped me build the Expo screens, set up the map and store search with Google Places, and approximate prices.

I made the product decisions like design, using certain technologies like Google Places, Render, Expo Go and I set up all the accounts, tested the products and fixed minor issues. Overall AI helped me do the heavy lifting and I supervised and intervened when decisions needed to be made.

---

## Why this project is interesting to me

My wife has Hashimoto's and has to avoid gluten. She constantly struggles when she wants to eat simple things. Sushi, bread and countless things in the modern world include gluten. I've always seen her struggle. Gluten-Free Locator can make her life much easier. One thing I learned throughout this project is that a lot of people in our circle are intolerant or sensitive to gluten. They have learned from their own experience where to find the food they want to eat. This app makes them collaborate to have the healthiest life in a very simple way. Without collaboration my wife wouldn't know where to eat gluten-free cinnamon rolls.

---

## Failover, scaling, performance, authentication, concurrency

- **Performance:** scans are one indexed read on `products.barcode`; no AI or external API call for the 434k known products. Store and food searches use `$geoNear` on a `2dsphere` index; recipe matching uses a multikey index.
- **Scaling:** the API is stateless (JWT), so more Render instances can be added. The database is Atlas M0 (≈358 MB of 512 MB); the next step is Atlas Flex/M10. Per-user data is bounded (scan history capped at 200).
- **Failover:** if USDA is down, lookups fall back to Open Food Facts; if both are down the app says so instead of guessing. If the AI is down, scans still work because verdicts are precomputed. Atlas M0 runs as a 3-node replica set managed by MongoDB. Render's free tier sleeps when idle (about a 1-minute cold start), and a paid plan would keep it always on.
- **Authentication:** email + password, hashed with scrypt; JWT (30-day expiry) required for anything that writes. Users can only edit or delete their own recipes, reports and history. All API keys live on the server (Render environment), never in the app or GitHub.
- **Concurrency:** writes use atomic MongoDB operations: `$inc` for daily quotas, upserts for products and stores, a unique index on Google place IDs so two people adding the same store at once get one store, and "report the same item again" counts as a confirmation instead of a duplicate.

---

## Share

Yes, share.
