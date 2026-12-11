import express from 'express';
import cors from 'cors';
import { dbStatus } from './db.js';
import productsRouter from './routes/products.js';
import authRouter from './routes/auth.js';
import recipesRouter from './routes/recipes.js';
import storesRouter from './routes/stores.js';
import sightingsRouter from './routes/sightings.js';
import offeringsRouter from './routes/offerings.js';
import scansRouter from './routes/scans.js';
import findsRouter from './routes/finds.js';

const app = express();
app.use(cors());
// Label photos are big (base64 JPEG); every other route keeps the small limit.
app.use(['/products/:barcode/label', '/products/:barcode/certification'], express.json({ limit: '8mb' }));
app.use(express.json({ limit: '100kb' }));

app.get('/health', (req, res) => {
  res.json({ ok: true, db: dbStatus(), time: new Date().toISOString() });
});

app.use('/auth', authRouter);
app.use('/products', productsRouter);
app.use('/recipes', recipesRouter);
app.use('/stores', storesRouter);
app.use('/sightings', sightingsRouter);
app.use('/offerings', offeringsRouter);
app.use('/scans', scansRouter);
app.use('/finds', findsRouter);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  // Turn Mongoose/Mongo errors into clear 4xx responses instead of 500s.
  if (err.name === 'CastError') { err.status = 400; err.message = `Invalid ${err.path}`; }
  if (err.name === 'ValidationError') { err.status = 400; err.message = Object.values(err.errors).map((e) => e.message).join('; '); }
  if (err.code === 11000) { err.status = 409; err.message = 'That already exists'; }
  if (err.type === 'entity.parse.failed') { err.status = 400; err.message = 'Request body is not valid JSON'; }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && !err.status ? 'Server error' : err.message, ...(err.flagged ? { flagged: err.flagged } : {}), ...(err.details ?? {}) });
});

export default app;
