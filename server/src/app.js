import express from 'express';
import cors from 'cors';
import { dbStatus } from './db.js';
import productsRouter from './routes/products.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));

app.get('/health', (req, res) => {
  res.json({ ok: true, db: dbStatus(), time: new Date().toISOString() });
});

app.use('/products', productsRouter);
// Coming next: /recipes, /stores, /sightings, /auth

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

export default app;
