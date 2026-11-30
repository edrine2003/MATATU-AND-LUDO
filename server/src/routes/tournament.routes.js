const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requireAuth } = require('../utils/auth');
const { avatarFor } = require('../utils/serialize');
const tEngine = require('../games/tournament/engine');

const router = express.Router();

function roomCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

const createSchema = z.object({
  name: z.string().trim().min(3).max(50),
  gameType: z.enum(['matatu', 'ludo', 'chess']),
  maxPlayers: z.number().int().refine(n => [4, 8].includes(n), { message: 'maxPlayers must be 4 or 8' }),
});

// List tournaments
router.get('/', requireAuth, async (req, res) => {
  const { status } = req.query;
  const tournaments = await prisma.tournament.findMany({
    where: status ? { status } : {},
    include: {
      participants: { include: { user: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  res.json({ tournaments: tournaments.map(t => serializeTournament(t)) });
});

// Create
router.post('/', requireAuth, async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { name, gameType, maxPlayers } = parsed.data;

  const tournament = await prisma.tournament.create({
    data: {
      name, gameType, maxPlayers,
      createdById: req.user.id,
      participants: { create: { userId: req.user.id } },
    },
    include: { participants: { include: { user: true } } },
  });
  res.status(201).json({ tournament: serializeTournament(tournament) });
});

// Get single
router.get('/:id', requireAuth, async (req, res) => {
  const t = await prisma.tournament.findUnique({
    where: { id: req.params.id },
    include: { participants: { include: { user: true } } },
  });
  if (!t) return res.status(404).json({ error: 'Tournament not found' });
  res.json({ tournament: serializeTournament(t) });
});

// Join
router.post('/:id/join', requireAuth, async (req, res) => {
  const t = await prisma.tournament.findUnique({
    where: { id: req.params.id },
    include: { participants: true },
  });
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.status !== 'registration') return res.status(409).json({ error: 'Registration is closed' });
  if (t.participants.length >= t.maxPlayers) return res.status(409).json({ error: 'Tournament is full' });
  if (t.participants.some(p => p.userId === req.user.id)) return res.status(409).json({ error: 'Already joined' });

  await prisma.tournamentParticipant.create({ data: { tournamentId: t.id, userId: req.user.id } });
  const updated = await prisma.tournament.findUnique({
    where: { id: t.id },
    include: { participants: { include: { user: true } } },
  });
  res.json({ tournament: serializeTournament(updated) });
});

// Leave (only during registration)
router.delete('/:id/leave', requireAuth, async (req, res) => {
  const t = await prisma.tournament.findUnique({ where: { id: req.params.id } });
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.status !== 'registration') return res.status(409).json({ error: 'Cannot leave after registration closes' });
  if (t.createdById === req.user.id) return res.status(400).json({ error: 'Host cannot leave — delete instead' });

  await prisma.tournamentParticipant.deleteMany({
    where: { tournamentId: t.id, userId: req.user.id },
  });
  res.json({ success: true });
});

// Start (host only) — builds the bracket and creates rooms for first-round matches
router.post('/:id/start', requireAuth, async (req, res) => {
  const t = await prisma.tournament.findUnique({
    where: { id: req.params.id },
    include: { participants: { include: { user: true } } },
  });
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.createdById !== req.user.id) return res.status(403).json({ error: 'Only the host can start' });
  if (t.status !== 'registration') return res.status(409).json({ error: 'Already started' });
  if (t.participants.length < 2) return res.status(400).json({ error: 'Need at least 2 participants' });

  const playerIds = t.participants.map(p => p.userId);
  const bracket = tEngine.createBracket(playerIds, t.gameType);

  // Create a GameRoom for each pending first-round match
  const maxPerGame = t.gameType === 'chess' ? 2 : 4;
  for (const match of tEngine.pendingMatches(bracket)) {
    let code;
    while (true) {
      code = roomCode();
      const existing = await prisma.gameRoom.findUnique({ where: { code } });
      if (!existing) break;
    }
    const room = await prisma.gameRoom.create({
      data: {
        code, gameType: t.gameType,
        isPrivate: true,
        maxPlayers: 2,
        createdById: match.player1,
        members: { create: [{ userId: match.player1 }, { userId: match.player2 }] },
      },
    });
    match.roomCode = room.code;
    match.status = 'active';
  }

  const updated = await prisma.tournament.update({
    where: { id: t.id },
    data: { status: 'active', bracket: JSON.stringify(bracket) },
    include: { participants: { include: { user: true } } },
  });

  // Notify all participants via socket
  const io = global._io;
  if (io) {
    for (const p of t.participants) {
      io.to(`user:${p.userId}`).emit('tournament:started', {
        tournamentId: t.id,
        bracket,
      });
    }
  }

  res.json({ tournament: serializeTournament(updated) });
});

// Report a match result (called automatically by game engine, or manually by host)
router.post('/:id/result', requireAuth, async (req, res) => {
  const { matchId, winnerId } = req.body;
  if (!matchId || !winnerId) return res.status(400).json({ error: 'matchId and winnerId required' });

  const t = await prisma.tournament.findUnique({ where: { id: req.params.id } });
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.createdById !== req.user.id) return res.status(403).json({ error: 'Host only' });

  const bracket = JSON.parse(t.bracket);
  tEngine.recordResult(bracket, matchId, winnerId);

  // Create rooms for next-round pending matches
  for (const match of tEngine.pendingMatches(bracket)) {
    if (match.roomCode) continue; // already has a room
    let code;
    while (true) {
      code = roomCode();
      const existing = await prisma.gameRoom.findUnique({ where: { code } });
      if (!existing) break;
    }
    await prisma.gameRoom.create({
      data: {
        code, gameType: t.gameType,
        isPrivate: true, maxPlayers: 2,
        createdById: match.player1,
        members: { create: [{ userId: match.player1 }, { userId: match.player2 }] },
      },
    });
    match.roomCode = code;
    match.status = 'active';
  }

  const status = bracket.champion ? 'finished' : 'active';
  const updated = await prisma.tournament.update({
    where: { id: t.id },
    data: { status, bracket: JSON.stringify(bracket) },
    include: { participants: { include: { user: true } } },
  });

  const io = global._io;
  if (io) {
    for (const p of await prisma.tournamentParticipant.findMany({ where: { tournamentId: t.id } })) {
      io.to(`user:${p.userId}`).emit('tournament:update', { tournamentId: t.id, bracket });
    }
  }

  res.json({ tournament: serializeTournament(updated) });
});

function serializeTournament(t) {
  const bracket = JSON.parse(t.bracket || '{}');
  return {
    id: t.id,
    name: t.name,
    gameType: t.gameType,
    status: t.status,
    maxPlayers: t.maxPlayers,
    createdById: t.createdById,
    participants: t.participants.map(p => ({
      id: p.userId,
      username: p.user.username,
      avatar: avatarFor(p.user.avatarIndex),
    })),
    bracket,
    champion: bracket.champion || null,
    createdAt: t.createdAt,
  };
}

module.exports = router;
