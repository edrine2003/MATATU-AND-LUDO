const express = require('express');
const prisma = require('../db');
const { requireAuth } = require('../utils/auth');
const { avatarFor } = require('../utils/serialize');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const { game } = req.query; // "matatu" | "ludo" | "chess" | undefined (overall)
  const orderField = game ? undefined : 'rating';

  const stats = await prisma.playerStats.findMany({
    include: { user: true },
    orderBy: { rating: 'desc' },
    take: 50,
  });

  let sorted = stats;
  if (game === 'matatu') {
    sorted = [...stats].sort((a, b) => b.matatuWins - a.matatuWins);
  } else if (game === 'ludo') {
    sorted = [...stats].sort((a, b) => b.ludoWins - a.ludoWins);
  } else if (game === 'chess') {
    sorted = [...stats].sort((a, b) => b.chessWins - a.chessWins);
  }

  const entries = sorted.map((s, i) => ({
    rank: i + 1,
    player: {
      id: s.user.id,
      username: s.user.username,
      avatar: avatarFor(s.user.avatarIndex),
    },
    rating: s.rating,
    totalWins: s.totalWins,
    totalLosses: s.totalLosses,
    gameWins:
      game === 'matatu'
        ? s.matatuWins
        : game === 'ludo'
        ? s.ludoWins
        : game === 'chess'
        ? s.chessWins
        : s.totalWins,
  }));

  res.json({ leaderboard: entries });
});

module.exports = router;
