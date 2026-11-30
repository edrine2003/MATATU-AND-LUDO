/**
 * Matatu game manager: owns live Matatu games, pairs them to DB rooms/matches,
 * validates moves, and broadcasts state to room members.
 */
const prisma = require('../../db');
const engine = require('./engine');

// roomId -> game session
const sessions = new Map();

async function getSession(roomId) {
  return sessions.get(roomId);
}

/** Create a new Matatu game for a room (all current members play). */
async function startGame(roomCode) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: roomCode },
    include: { members: { include: { user: true } }, match: true },
  });
  if (!room) return { error: 'Room not found' };
  if (room.gameType !== 'matatu') return { error: 'Not a Matatu room' };
  if (room.status !== 'waiting') return { error: 'Game already running' };

  const playerIds = room.members.map((m) => m.userId);
  if (playerIds.length < 2) return { error: 'Need at least 2 players to start' };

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
        roomId: room.id,
        gameType: 'matatu',
        gameState: JSON.stringify(state),
        players: {
          create: playerIds.map((pid) => ({ userId: pid })),
        },
      },
    });
  }

  await prisma.gameRoom.update({
    where: { id: room.id },
    data: { status: 'in_progress' },
  });

  sessions.set(room.id, {
    roomId: room.id,
    roomCode: room.code,
    matchId: match.id,
    state,
    playerIds,
  });

  return { session: sessions.get(room.id) };
}

/** Broadcast per-player views of the game state. */
function broadcastState(session) {
  const io = global._io;
  if (!io) return;

  for (const pid of session.playerIds) {
    const view = engine.viewFor(session.state, pid);
    io.to(`user:${pid}`).emit('matatu:state', {
      roomCode: session.roomCode,
      view,
    });
  }
  // Also send to the room channel (spectators / late joiners get generic view)
  io.to(`room:${session.roomId}`).emit('matatu:state', {
    roomCode: session.roomCode,
    generic: {
      topCard: engine.topCard(session.state),
      activeSuit: session.state.activeSuit,
      turnPlayerId: engine.currentPlayer(session.state),
      handCounts: Object.fromEntries(
        session.playerIds.map((pid) => [pid, session.state.hands[pid].length])
      ),
      winner: session.state.winner,
      log: session.state.log.slice(-30),
    },
  });
}

function emitError(socket, message) {
  socket.emit('matatu:error', { message });
}

/** Finish a game: persist match result, update stats + ELO, notify everyone. */
async function finishGame(session, winnerId, reason = 'win') {
  // Guard: once removed from sessions, skip duplicate calls
  if (!sessions.has(session.roomId)) return;
  sessions.delete(session.roomId); // remove immediately to prevent re-entry
  const io = global._io;

  // Mark the match finished
  await prisma.match.update({
    where: { id: session.matchId },
    data: {
      status: 'finished',
      finishedAt: new Date(),
      gameState: JSON.stringify(session.state),
    },
  });

  // Set winner flag
  await prisma.matchPlayer.updateMany({
    where: { matchId: session.matchId, userId: winnerId },
    data: { isWinner: true, rank: 1, score: 1 },
  });
  await prisma.matchPlayer.updateMany({
    where: { matchId: session.matchId, userId: { not: winnerId } },
    data: { isWinner: false, rank: 2, score: 0 },
  });

  // Update per-game W/L and totals
  for (const pid of session.playerIds) {
    const isWinner = pid === winnerId;
    await prisma.playerStats.update({
      where: { userId: pid },
      data: {
        ...(isWinner
          ? { matatuWins: { increment: 1 }, totalWins: { increment: 1 } }
          : { matatuLosses: { increment: 1 }, totalLosses: { increment: 1 } }),
      },
    });
  }

  // ELO update
  const stats = await prisma.playerStats.findMany({
    where: { userId: { in: session.playerIds } },
  });
  const newRatings = engine.updateElo(
    session.playerIds.map((pid) => ({
      id: pid,
      rating: stats.find((s) => s.userId === pid)?.rating || 1000,
    })),
    winnerId
  );
  for (const [pid, rating] of Object.entries(newRatings)) {
    await prisma.playerStats.update({ where: { userId: pid }, data: { rating } });
  }

  await prisma.gameRoom.update({
    where: { id: session.roomId },
    data: { status: 'finished' },
  });

  // sessions.delete already called at top of function

  io.to(`room:${session.roomId}`).emit('matatu:gameover', {
    roomCode: session.roomCode,
    winnerId,
    reason,
    newRatings,
  });
}

module.exports = {
  startGame,
  getSession,
  broadcastState,
  finishGame,
  sessions,
};
