const express = require('express');
const prisma = require('../db');
const { requireAuth } = require('../utils/auth');
const { avatarFor } = require('../utils/serialize');

const router = express.Router();

// My match history (paginated)
router.get('/me', requireAuth, async (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(50, parseInt(req.query.limit) || 20);
  const game  = req.query.game; // optional filter

  const participations = await prisma.matchPlayer.findMany({
    where: {
      userId: req.user.id,
      ...(game ? { match: { gameType: game } } : {}),
    },
    include: {
      match: {
        include: {
          players: { include: { user: true } },
          room: true,
        },
      },
    },
    orderBy: { match: { startedAt: 'desc' } },
    skip: (page - 1) * limit,
    take: limit,
  });

  const total = await prisma.matchPlayer.count({
    where: {
      userId: req.user.id,
      ...(game ? { match: { gameType: game } } : {}),
    },
  });

  res.json({
    matches: participations.map(p => serializeMatch(p.match, req.user.id)),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
});

// Single match detail (includes full game state for replay)
router.get('/:matchId', requireAuth, async (req, res) => {
  const match = await prisma.match.findUnique({
    where: { id: req.params.matchId },
    include: {
      players: { include: { user: true } },
      room: true,
    },
  });
  if (!match) return res.status(404).json({ error: 'Match not found' });

  // Only participants (or in-progress spectators) can view
  const isParticipant = match.players.some(p => p.userId === req.user.id);
  if (!isParticipant) return res.status(403).json({ error: 'Not a participant' });

  let gameState = null;
  try { gameState = JSON.parse(match.gameState); } catch {}

  res.json({ match: serializeMatch(match, req.user.id), gameState });
});

// Public profile match history (no auth gate on the records, only identity)
router.get('/player/:userId', requireAuth, async (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(50, parseInt(req.query.limit) || 20);

  const participations = await prisma.matchPlayer.findMany({
    where: { userId: req.params.userId },
    include: {
      match: { include: { players: { include: { user: true } }, room: true } },
    },
    orderBy: { match: { startedAt: 'desc' } },
    skip: (page - 1) * limit,
    take: limit,
  });

  res.json({ matches: participations.map(p => serializeMatch(p.match, req.params.userId)) });
});

function serializeMatch(match, viewerId) {
  const myEntry = match.players.find(p => p.userId === viewerId);
  return {
    id: match.id,
    gameType: match.gameType,
    status: match.status,
    startedAt: match.startedAt,
    finishedAt: match.finishedAt,
    roomCode: match.room?.code,
    result: myEntry?.isWinner ? 'win' : myEntry ? 'loss' : 'unknown',
    players: match.players.map(p => ({
      id: p.userId,
      username: p.user.username,
      avatar: avatarFor(p.user.avatarIndex),
      isWinner: p.isWinner,
      score: p.score,
      rank: p.rank,
    })),
  };
}

module.exports = router;
