# Hours Log for Final Project

**Project:** gluten-locator — gluten-free product search engine
**Stack:** React Native (Expo), MongoDB, Node.js
**Goal:** 30–40 hours

| Date | Hours | Work Completed |
|------|------:|----------------|
| Nov 18, 2026 | 1.0 | Brainstormed project idea (gluten-free food app); researched barcode lookup via Open Food Facts API; decided on MongoDB for data storage; created GitHub repo `gluten-locator` |
| Nov 19, 2026 | 2.0 | Researched Expo Go; created initial design for the final project (project plan, ERD, system design diagram, daily goals) |
| Dec 2, 2026 | 2.0 | _(describe work)_ |
| Dec 3, 2026 | 5.0 | Revised schedule and scope (4 verdict labels, database recipes, Claude Haiku for AI, pantry cut); set up MongoDB Atlas cluster and Express server with Mongoose models for 5 collections + DB smoke test (read/write, `$lookup`, geo query); built `GET /products/:barcode` (USDA → Open Food Facts fallback, MongoDB cache) and gluten rules engine with tests; analyzed USDA Branded Foods bulk file (433,947 products) and fixed rule false positives; built Haiku Message Batches pipeline (prepare/submit/collect/import) and ran two 200-item test batches to tune the prompt |

**Total hours:** 10.0
