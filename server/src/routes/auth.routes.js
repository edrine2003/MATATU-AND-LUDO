const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { signToken, hashPassword, verifyPassword } = require('../utils/auth');
const { fullProfile } = require('../utils/serialize');
const config = require('../config');

const router = express.Router();

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(20)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers and underscores'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  avatarIndex: z.number().int().min(0).max(11).optional(),
});

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { email, username, password, avatarIndex } = parsed.data;

  const [emailTaken, nameTaken] = await Promise.all([
    prisma.user.findUnique({ where: { email } }),
    prisma.user.findUnique({ where: { username } }),
  ]);
  if (emailTaken) return res.status(409).json({ error: 'Email is already registered' });
  if (nameTaken) return res.status(409).json({ error: 'Username is already taken' });

  const user = await prisma.user.create({
    data: {
      email,
      username,
      password: await hashPassword(password),
      avatarIndex: avatarIndex ?? 0,
      wallet: { create: { demoBalance: config.startingBalance } },
      stats: { create: {} },
    },
  });

  const token = signToken(user);
  res.status(201).json({ token, user: await fullProfile(user.id) });
});

const loginSchema = z.object({
  login: z.string().trim().min(3),
  password: z.string().min(1),
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Login and password are required' });
  }
  const { login, password } = parsed.data;
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: login.toLowerCase() }, { username: login }],
    },
  });
  if (!user || !(await verifyPassword(password, user.password))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = signToken(user);
  res.json({ token, user: await fullProfile(user.id) });
});

module.exports = router;
