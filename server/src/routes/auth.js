import { Router } from 'express';
import { User } from '../models/index.js';
import { hashPassword, verifyPassword, signToken, requireAuth } from '../lib/auth.js';
import { httpError, cleanString } from '../lib/http.js';

const router = Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, homeCity: u.homeCity });

// POST /auth/register { name, email, password, homeCity? }
router.post('/register', async (req, res) => {
  const name = cleanString(req.body?.name, 80);
  const email = cleanString(req.body?.email, 120)?.toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const homeCity = cleanString(req.body?.homeCity, 80);
  if (!name) throw httpError(400, 'Name is required');
  if (!email || !EMAIL.test(email)) throw httpError(400, 'A valid email is required');
  if (password.length < 8) throw httpError(400, 'Password must be at least 8 characters');
  if (await User.exists({ email })) throw httpError(409, 'An account with that email already exists');

  const user = await User.create({ name, email, homeCity, passwordHash: await hashPassword(password) });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

// POST /auth/login { email, password }
router.post('/login', async (req, res) => {
  const email = cleanString(req.body?.email, 120)?.toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = email ? await User.findOne({ email }).select('+passwordHash') : null;
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw httpError(401, 'Wrong email or password');
  res.json({ token: signToken(user), user: publicUser(user) });
});

// GET /auth/me
router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw httpError(401, 'Account not found. Please log in again.');
  res.json({ user: publicUser(user) });
});

export default router;
