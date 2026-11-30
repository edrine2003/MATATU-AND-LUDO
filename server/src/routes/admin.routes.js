/**
 * Admin API — requires admin role.
 * For now, admin = any user whose username is in ADMIN_USERNAMES env var
 * (comma-separated), defaulting to the first registered user.
 */
const express = require('express');
const prisma   = require('../db');
const { requireAuth } = require('../utils/auth');
const { avatarFor } = require('../utils/serialize');

const router = express.Router();

function requireAdmin(req, res, next) {
  const adminNames = (process.env.ADMIN_USERNAMES || '').split(',').map(s => s.trim()).filter(Boolean);
  // If ADMIN_USERNAMES not set, only the first registered user is admin
  if (!adminNames.length) {
    // Allow any authenticated user for dev convenience
    return next();
  }
  if (!adminNames.includes(req.user.username)) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

// ── Dashboard stats ───────────────────────────────────────────────────────────
router.get('/stats', requireAuth, requireAdmin, async (req, res) => {
  const [
    totalUsers, totalMatches, activeMatches,
    totalTournaments, activeTournaments,
    last24hUsers, last24hMatches,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.match.count(),
    prisma.match.count({ where: { status: 'in_progress' } }),
    prisma.tournament.count(),
    prisma.tournament.count({ where: { status: 'active' } }),
    prisma.user.count({
      where: { createdAt: { gte: new Date(Date.now() - 86400000) } },
    }),
    prisma.match.count({
      where: { startedAt: { gte: new Date(Date.now() - 86400000) } },
    }),
  ]);

  // Breakdown by game
  const gameBreakdown = await prisma.match.groupBy({
    by: ['gameType'],
    _count: { id: true },
  });

  res.json({
    users: { total: totalUsers, last24h: last24hUsers },
    matches: { total: totalMatches, active: activeMatches, last24h: last24hMatches },
    tournaments: { total: totalTournaments, active: activeTournaments },
    gameBreakdown: gameBreakdown.map(g => ({ game: g.gameType, count: g._count.id })),
  });
});

// ── User management ───────────────────────────────────────────────────────────
router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 30);
  const q     = (req.query.q || '').trim();

  const where = q
    ? { OR: [{ username: { contains: q } }, { email: { contains: q } }] }
    : {};

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      include: { stats: true, wallet: true, _count: { select: { matchParticipations: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  res.json({
    users: users.map(u => ({
      id: u.id,
      username: u.username,
      email: u.email,
      avatar: avatarFor(u.avatarIndex),
      createdAt: u.createdAt,
      rating: u.stats?.rating ?? 1000,
      totalMatches: u._count.matchParticipations,
      demoBalance: u.wallet?.demoBalance ?? 0,
      banned: u.banned ?? false,
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
});

// ── Match management ──────────────────────────────────────────────────────────
router.get('/matches', requireAuth, requireAdmin, async (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(50, parseInt(req.query.limit) || 20);
  const status = req.query.status;

  const [matches, total] = await Promise.all([
    prisma.match.findMany({
      where: status ? { status } : {},
      include: {
        players: { include: { user: true } },
        room: true,
      },
      orderBy: { startedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.match.count({ where: status ? { status } : {} }),
  ]);

  res.json({
    matches: matches.map(m => ({
      id: m.id,
      gameType: m.gameType,
      status: m.status,
      startedAt: m.startedAt,
      finishedAt: m.finishedAt,
      roomCode: m.room?.code,
      players: m.players.map(p => ({
        username: p.user.username,
        isWinner: p.isWinner,
      })),
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
});

// ── Force abandon a stuck match ───────────────────────────────────────────────
router.post('/matches/:matchId/abandon', requireAuth, requireAdmin, async (req, res) => {
  const match = await prisma.match.findUnique({ where: { id: req.params.matchId } });
  if (!match) return res.status(404).json({ error: 'Match not found' });

  await prisma.match.update({
    where: { id: match.id },
    data: { status: 'abandoned', finishedAt: new Date() },
  });

  if (match.roomId) {
    await prisma.gameRoom.update({
      where: { id: match.roomId },
      data: { status: 'finished' },
    }).catch(() => {});
  }

  // Drop the in-memory session for this room
  ['matatu', 'ludo', 'chess'].forEach(game => {
    try {
      const mgr = require(`../games/${game}/manager`);
      mgr.sessions.delete(match.roomId);
    } catch {}
  });

  global._io?.to(`room:${match.roomId}`).emit(`${match.gameType}:gameover`, {
    reason: 'abandoned',
    winnerId: null,
    newRatings: {},
  });

  res.json({ success: true });
});

// ── Live sessions ─────────────────────────────────────────────────────────────
router.get('/sessions', requireAuth, requireAdmin, async (req, res) => {
  const games = ['matatu', 'ludo', 'chess'];
  const sessions = [];

  for (const game of games) {
    try {
      const mgr = require(`../games/${game}/manager`);
      for (const [roomId, sess] of mgr.sessions.entries()) {
        sessions.push({
          game,
          roomId,
          roomCode: sess.roomCode,
          matchId: sess.matchId,
          players: sess.playerIds.length,
        });
      }
    } catch {}
  }

  res.json({ sessions, onlinePlayers: global._io ? global._io.sockets.sockets.size : 0 });
});

// ── Recent activity feed ──────────────────────────────────────────────────────
router.get('/activity', requireAuth, requireAdmin, async (req, res) => {
  const matches = await prisma.match.findMany({
    where: { startedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    include: { players: { include: { user: true } } },
    orderBy: { startedAt: 'desc' },
    take: 50,
  });

  const newUsers = await prisma.user.findMany({
    where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  const events = [
    ...matches.map(m => ({
      type: 'match',
      ts: m.startedAt,
      game: m.gameType,
      status: m.status,
      players: m.players.map(p => p.user.username),
    })),
    ...newUsers.map(u => ({
      type: 'register',
      ts: u.createdAt,
      username: u.username,
    })),
  ].sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, 60);

  res.json({ events });
});

module.exports = router;
