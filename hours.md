# Hours Log for Final Project

**Project:** gluten-locator — gluten-free product search engine
**Stack:** React Native (Expo), MongoDB, Node.js
**Goal:** 30–40 hours

| Date | Hours | Work Completed |
|------|------:|----------------|
| Nov 18, 2026 | 1.0 | Brainstormed project idea (gluten-free food app); researched barcode lookup via Open Food Facts API; decided on MongoDB for data storage; created GitHub repo `gluten-locator` |
| Nov 19, 2026 | 2.0 | Researched Expo Go; created initial design for the final project (project plan, ERD, system design diagram, daily goals) |
| Nov 23, 2026 | 3.0 | Tested data and worked with it |
| Nov 26, 2026 | 3.0 | Filtered some data; worked with different models to decide which one to use |
| Dec 2, 2026 | 2.0 | Researched BYU grant |
| Dec 3, 2026 | 8.0 | Revised schedule and scope (4 verdict labels, database recipes, Claude Haiku for AI, pantry cut); set up MongoDB Atlas cluster and Express server with Mongoose models for 5 collections + DB smoke test (read/write, `$lookup`, geo query); built `GET /products/:barcode` (USDA → Open Food Facts fallback, MongoDB cache) and gluten rules engine with tests; analyzed USDA Branded Foods bulk file (433,947 products) and fixed rule false positives; built Haiku Message Batches pipeline (prepare/submit/collect/import) and ran two 200-item test batches to tune the prompt; submitted full Haiku batch (153,375 ingredient lists); built Expo app (Expo Router tabs, camera barcode scanner, verdict screen connected to the API) |
| Dec 6, 2026 | _(hours)_ | Built auth (register/login, JWT), stores and sightings ("I saw it at a store"), seed recipes and the Recipes screen, stores map, and label-photo reading for products not in the database |
| Dec 8, 2026 | 5.0 | Tested the app on iPhone with Expo Go and debugged it (Expo account sign-in, Node version, header/padding layout fix, ingredient cleanup); researched store-search options (Apple Maps vs. Google Places vs. Mapbox) and set up Google Places for store search; fixed UPC-E barcode lookup; added TheMealDB recipe import filtered by the gluten checker; added user scan history |
| Dec 8, 2026 (evening) | 2.0 | Deployed the API to Render (render.yaml Blueprint, environment variables, app now points to the hosted server instead of my Mac); debugged the deployment; added "Find food" search across store sightings and bakery/restaurant reports; barcode-only gluten-free certification from a package photo with 12-month / ingredient-change expiry and "report wrong" removal; removed "certified" from customer-reported items; automated USDA refresh that only sends new ingredient lists to Haiku |

**Total hours:** 26.0
