const prisma = require('../../db');
const engine = require('./engine');

const sessions = new Map(); // roomId → session

async function startGame(roomCode) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: roomCode },
    include: { members: { include: { user: true } }, match: true },
  });
  if (!room) return { error: 'Room not found' };
  if (room.gameType !== 'ludo') return { error: 'Not a Ludo room' };
  if (room.status !== 'waiting') return { error: 'Game already running' };

  const playerIds = room.members.map(m => m.userId);
  if (playerIds.length < 2) return { error: 'Need at least 2 players' };

  const state = engine.newGame(playerIds);

  let match;
  if (room.match) {
    match = room.match;
    await prisma.match.update({
      where: { id: match.id },
      data: { gameState: JSON.stringify(state), status: 'in_progress', startedAt: new Date() },
    });
  } else {
    match = await prisma.match.create({
      data: {
        roomId: room.id, gameType: 'ludo',
        gameState: JSON.stringify(state),
        players: { create: playerIds.map(pid => ({ userId: pid })) },
      },
    });
  }

  await prisma.gameRoom.update({ where: { id: room.id }, data: { status: 'in_progress' } });

  sessions.set(room.id, { roomId: room.id, roomCode: room.code, matchId: match.id, state, playerIds });
  return { session: sessions.get(room.id) };
}

function broadcastState(session) {
  const io = global._io;
  if (!io) return;
  for (const pid of session.playerIds) {
    const view = engine.viewFor(session.state, pid);
    io.to(`user:${pid}`).emit('ludo:state', { roomCode: session.roomCode, view });
  }
  // Generic broadcast for spectators
  io.to(`room:${session.roomId}`).emit('ludo:state', {
    roomCode: session.roomCode,
    generic: {
      pieces: session.state.pieces,
      colorOf: session.state.colorOf,
      turnPlayerId: engine.currentPlayer(session.state),
      dice: session.state.dice,
      winner: session.state.winner,
      log: session.state.log.slice(-20),
    },
  });
}

async function finishGame(session, winnerId, reason = 'win') {
  if (!sessions.has(session.roomId)) return;
  sessions.delete(session.roomId);

  await prisma.match.update({
    where: { id: session.matchId },
    data: { status: 'finished', finishedAt: new Date(), gameState: JSON.stringify(session.state) },
  });

  await prisma.matchPlayer.updateMany({
    where: { matchId: session.matchId, userId: winnerId },
    data: { isWinner: true, rank: 1, score: 1 },
  });
  await prisma.matchPlayer.updateMany({
    where: { matchId: session.matchId, userId: { not: winnerId } },
    data: { isWinner: false, rank: 2, score: 0 },
  });

  for (const pid of session.playerIds) {
    const isWinner = pid === winnerId;
    await prisma.playerStats.update({
      where: { userId: pid },
      data: isWinner
        ? { ludoWins: { increment: 1 }, totalWins: { increment: 1 } }
        : { ludoLosses: { increment: 1 }, totalLosses: { increment: 1 } },
    });
  }

  const stats = await prisma.playerStats.findMany({ where: { userId: { in: session.playerIds } } });
  const newRatings = engine.updateElo(
    session.playerIds.map(pid => ({
      id: pid,
      rating: stats.find(s => s.userId === pid)?.rating || 1000,
    })),
    winnerId
  );
  for (const [pid, rating] of Object.entries(newRatings)) {
    await prisma.playerStats.update({ where: { userId: pid }, data: { rating } });
  }

  await prisma.gameRoom.update({ where: { id: session.roomId }, data: { status: 'finished' } });

  global._io?.to(`room:${session.roomId}`).emit('ludo:gameover', {
    roomCode: session.roomCode, winnerId, reason, newRatings,
  });
}

module.exports = { startGame, broadcastState, finishGame, sessions };
