const express = require('express');
const prisma = require('../db');
const { requireAuth } = require('../utils/auth');
const { publicUser } = require('../utils/serialize');

const router = express.Router();

// List all friendships for current user
router.get('/', requireAuth, async (req, res) => {
  const friendships = await prisma.friendship.findMany({
    where: {
      OR: [{ senderId: req.user.id }, { receiverId: req.user.id }],
    },
    include: { sender: true, receiver: true },
  });

  const result = friendships.map((f) => {
    const other = f.senderId === req.user.id ? f.receiver : f.sender;
    return {
      id: f.id,
      status: f.status,
      direction: f.senderId === req.user.id ? 'sent' : 'received',
      user: publicUser(other),
    };
  });

  res.json({ friendships: result });
});

// Send friend request
router.post('/request/:targetId', requireAuth, async (req, res) => {
  const targetId = req.params.targetId;
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot add yourself' });
  }
  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) return res.status(404).json({ error: 'Player not found' });

  // Check if a friendship already exists (in either direction)
  const existing = await prisma.friendship.findFirst({
    where: {
      OR: [
        { senderId: req.user.id, receiverId: targetId },
        { senderId: targetId, receiverId: req.user.id },
      ],
    },
  });
  if (existing) {
    return res.status(409).json({ error: 'Friend request already exists', status: existing.status });
  }

  const friendship = await prisma.friendship.create({
    data: { senderId: req.user.id, receiverId: targetId },
    include: { receiver: true },
  });
  res.status(201).json({
    friendship: {
      id: friendship.id,
      status: friendship.status,
      user: publicUser(friendship.receiver),
    },
  });
});

// Accept or reject a request
router.patch('/:friendshipId', requireAuth, async (req, res) => {
  const { action } = req.body;
  if (!['accept', 'reject'].includes(action)) {
    return res.status(400).json({ error: 'action must be accept or reject' });
  }

  const friendship = await prisma.friendship.findUnique({
    where: { id: req.params.friendshipId },
  });
  if (!friendship) return res.status(404).json({ error: 'Request not found' });
  if (friendship.receiverId !== req.user.id) {
    return res.status(403).json({ error: 'Not authorised' });
  }
  if (friendship.status !== 'pending') {
    return res.status(409).json({ error: 'Request already responded to' });
  }

  const updated = await prisma.friendship.update({
    where: { id: friendship.id },
    data: { status: action === 'accept' ? 'accepted' : 'rejected' },
    include: { sender: true },
  });

  res.json({
    friendship: {
      id: updated.id,
      status: updated.status,
      user: publicUser(updated.sender),
    },
  });
});

// Remove a friendship
router.delete('/:friendshipId', requireAuth, async (req, res) => {
  const friendship = await prisma.friendship.findUnique({
    where: { id: req.params.friendshipId },
  });
  if (!friendship) return res.status(404).json({ error: 'Not found' });
  if (friendship.senderId !== req.user.id && friendship.receiverId !== req.user.id) {
    return res.status(403).json({ error: 'Not authorised' });
  }
  await prisma.friendship.delete({ where: { id: friendship.id } });
  res.json({ success: true });
});

module.exports = router;
