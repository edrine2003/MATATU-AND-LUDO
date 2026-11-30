const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requireAuth } = require('../utils/auth');
const { publicUser, fullProfile } = require('../utils/serialize');

const router = express.Router();

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: await fullProfile(req.user.id) });
});

const updateSchema = z.object({
  bio: z.string().trim().max(200).optional(),
  avatarIndex: z.number().int().min(0).max(11).optional(),
});

router.patch('/me', requireAuth, async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  await prisma.user.update({ where: { id: req.user.id }, data: parsed.data });
  res.json({ user: await fullProfile(req.user.id) });
});

// Search players by username (for friend invites)
router.get('/search', requireAuth, async (req, res) => {
  const q = (req.query.q || '').trim();
  if (q.length < 2) return res.json({ users: [] });
  const users = await prisma.user.findMany({
    where: {
      username: { contains: q },
      id: { not: req.user.id },
    },
    take: 10,
    orderBy: { username: 'asc' },
  });
  res.json({ users: users.map(publicUser) });
});

router.get('/:id', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: { stats: true },
  });
  if (!user) return res.status(404).json({ error: 'Player not found' });
  res.json({ user: await fullProfile(user.id) });
});

module.exports = router;
