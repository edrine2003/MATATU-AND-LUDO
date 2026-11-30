const prisma = require('../db');

const AVATAR_COUNT = 12;

function avatarFor(index) {
  const n = ((index % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
  const emojis = ['🦁', '🐅', '🦅', '🐘', '🦍', '🦏', '🐆', '🦓', '🦒', '🐃', '🦜', '🐊'];
  const colors = [
    '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6',
    '#eab308', '#22c55e', '#6366f1', '#ec4899', '#0ea5e9', '#f97316',
  ];
  return { index: n, emoji: emojis[n], color: colors[n] };
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    avatar: avatarFor(user.avatarIndex),
    bio: user.bio,
    createdAt: user.createdAt,
  };
}

async function fullProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { stats: true, wallet: true },
  });
  if (!user) return null;
  return {
    ...publicUser(user),
    stats: user.stats
      ? {
          rating: user.stats.rating,
          totalWins: user.stats.totalWins,
          totalLosses: user.stats.totalLosses,
          matatu: { wins: user.stats.matatuWins, losses: user.stats.matatuLosses },
          ludo: { wins: user.stats.ludoWins, losses: user.stats.ludoLosses },
          chess: { wins: user.stats.chessWins, losses: user.stats.chessLosses },
        }
      : null,
    wallet: user.wallet
      ? { demoBalance: user.wallet.demoBalance }
      : null,
  };
}

module.exports = { publicUser, fullProfile, avatarFor, AVATAR_COUNT };
