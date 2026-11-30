const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requireAuth } = require('../utils/auth');
const { rematchRoom } = require('../games/matatu/rematch');

const router = express.Router();

function roomCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

const createRoomSchema = z.object({
  gameType: z.enum(['matatu', 'ludo', 'chess']),
  isPrivate: z.boolean().optional().default(false),
  maxPlayers: z.number().int().min(2).max(4).optional(),
});

// Create a room
router.post('/', requireAuth, async (req, res) => {
  const parsed = createRoomSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { gameType, isPrivate, maxPlayers: rawMax } = parsed.data;
  const maxPlayers = rawMax ?? (gameType === 'chess' ? 2 : 4);

  let code;
  while (true) {
    code = roomCode();
    const existing = await prisma.gameRoom.findUnique({ where: { code } });
    if (!existing) break;
  }

  const room = await prisma.gameRoom.create({
    data: {
      code,
      gameType,
      isPrivate,
      maxPlayers,
      createdById: req.user.id,
      members: { create: { userId: req.user.id } },
    },
    include: { members: { include: { user: true } }, createdBy: true },
  });

  res.status(201).json({ room: serializeRoom(room, req.user.id) });
});

// Get public waiting rooms (lobby)
router.get('/lobby', requireAuth, async (req, res) => {
  const { gameType } = req.query;
  const where = {
    status: 'waiting',
    isPrivate: false,
    ...(gameType && gameType !== 'all' ? { gameType } : {}),
  };
  const rooms = await prisma.gameRoom.findMany({
    where,
    include: { members: { include: { user: true } }, createdBy: true },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  res.json({ rooms: rooms.map((r) => serializeRoom(r, req.user.id)) });
});

// Join room by code
router.post('/join/:code', requireAuth, async (req, res) => {
  const room = await prisma.gameRoom.findUnique({
    where: { code: req.params.code.toUpperCase() },
    include: { members: { include: { user: true } }, createdBy: true },
  });
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if (room.status !== 'waiting') return res.status(409).json({ error: 'Room is no longer open' });

  const alreadyIn = room.members.find((m) => m.userId === req.user.id);
  if (alreadyIn) return res.json({ room: serializeRoom(room, req.user.id) });
  if (room.members.length >= room.maxPlayers) {
    return res.status(409).json({ error: 'Room is full' });
  }

  await prisma.roomMember.create({ data: { roomId: room.id, userId: req.user.id } });
  const updated = await prisma.gameRoom.findUnique({
    where: { id: room.id },
    include: { members: { include: { user: true } }, createdBy: true },
  });
  res.json({ room: serializeRoom(updated, req.user.id) });
});

// Get single room
router.get('/:code', requireAuth, async (req, res) => {
  const room = await prisma.gameRoom.findUnique({
    where: { code: req.params.code.toUpperCase() },
    include: { members: { include: { user: true } }, createdBy: true },
  });
  if (!room) return res.status(404).json({ error: 'Room not found' });
  res.json({ room: serializeRoom(room, req.user.id) });
});

// Ready up
router.patch('/:code/ready', requireAuth, async (req, res) => {
  const room = await prisma.gameRoom.findUnique({ where: { code: req.params.code.toUpperCase() } });
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const member = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId: req.user.id } },
  });
  if (!member) return res.status(403).json({ error: 'You are not in this room' });
  await prisma.roomMember.update({
    where: { id: member.id },
    data: { isReady: !member.isReady },
  });
  const updated = await prisma.gameRoom.findUnique({
    where: { id: room.id },
    include: { members: { include: { user: true } }, createdBy: true },
  });
  res.json({ room: serializeRoom(updated, req.user.id) });
});

// Rematch: reset a finished room for a new round
router.post('/:code/rematch', requireAuth, async (req, res) => {
  const result = await rematchRoom(req.params.code.toUpperCase(), req.user.id);
  if (result.error) return res.status(400).json({ error: result.error });
  res.json(result);
});

// Leave room
router.delete('/:code/leave', requireAuth, async (req, res) => {
  const room = await prisma.gameRoom.findUnique({
    where: { code: req.params.code.toUpperCase() },
    include: { members: true },
  });
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const member = room.members.find((m) => m.userId === req.user.id);
  if (!member) return res.status(400).json({ error: 'You are not in this room' });
  await prisma.roomMember.delete({ where: { id: member.id } });

  // If the creator leaves and others remain, transfer ownership
  const remaining = room.members.filter((m) => m.userId !== req.user.id);
  if (room.createdById === req.user.id && remaining.length > 0) {
    await prisma.gameRoom.update({
      where: { id: room.id },
      data: { createdById: remaining[0].userId },
    });
  }
  // If nobody left, delete the room
  if (remaining.length === 0) {
    await prisma.gameRoom.delete({ where: { id: room.id } });
  }
  res.json({ success: true });
});

function serializeRoom(room, currentUserId) {
  const { avatarFor } = require('../utils/serialize');
  return {
    id: room.id,
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    isPrivate: room.isPrivate,
    maxPlayers: room.maxPlayers,
    createdBy: { id: room.createdBy.id, username: room.createdBy.username },
    isHost: room.createdById === currentUserId,
    members: room.members.map((m) => ({
      id: m.userId,
      username: m.user.username,
      avatar: avatarFor(m.user.avatarIndex),
      isReady: m.isReady,
    })),
    isFull: room.members.length >= room.maxPlayers,
    createdAt: room.createdAt,
  };
}

module.exports = router;
