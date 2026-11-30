const prisma = require('../../db');
const engine = require('./engine');

const sessions = new Map();

async function startGame(roomCode) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: roomCode },
    include: { members: { include: { user: true } }, match: true },
  });
  if (!room) return { error: 'Room not found' };
  if (room.gameType !== 'chess') return { error: 'Not a Chess room' };
  if (room.status !== 'waiting') return { error: 'Game already running' };

  const playerIds = room.members.map(m => m.userId);
  if (playerIds.length !== 2) return { error: 'Chess requires exactly 2 players' };

  // Randomly assign colors
  const shuffled = [...playerIds].sort(() => Math.random() - 0.5);
  const [whiteId, blackId] = shuffled;
  // Parse time control from room name or a future field; default untimed
  const timeControl = null; // e.g. { minutes: 5, incrementSecs: 3 } for blitz
  const state = engine.newGame(whiteId, blackId, timeControl);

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
        roomId: room.id, gameType: 'chess',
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
    io.to(`user:${pid}`).emit('chess:state', {
      roomCode: session.roomCode,
      view: engine.viewFor(session.state, pid),
    });
  }
  io.to(`room:${session.roomId}`).emit('chess:state', {
    roomCode: session.roomCode,
    generic: {
      fen: session.state.fen,
      turn: session.state.turn,
      turnPlayerId: engine.currentPlayer(session.state),
      status: session.state.status,
      winner: session.state.winner,
      moveHistory: session.state.moves.map(m => m.san),
    },
  });
}

async function finishGame(session, winnerId, reason = 'checkmate') {
  if (!sessions.has(session.roomId)) return;
  sessions.delete(session.roomId);

  await prisma.match.update({
    where: { id: session.matchId },
    data: { status: 'finished', finishedAt: new Date(), gameState: JSON.stringify(session.state) },
  });

  if (winnerId) {
    await prisma.matchPlayer.updateMany({
      where: { matchId: session.matchId, userId: winnerId },
      data: { isWinner: true, rank: 1, score: 1 },
    });
    await prisma.matchPlayer.updateMany({
      where: { matchId: session.matchId, userId: { not: winnerId } },
      data: { isWinner: false, rank: 2, score: 0 },
    });
  }

  for (const pid of session.playerIds) {
    const isWinner = pid === winnerId;
    const isDraw = !winnerId;
    await prisma.playerStats.update({
      where: { userId: pid },
      data: isDraw
        ? {}  // draws don't count as W or L
        : isWinner
          ? { chessWins: { increment: 1 }, totalWins: { increment: 1 } }
          : { chessLosses: { increment: 1 }, totalLosses: { increment: 1 } },
    });
  }

  const stats = await prisma.playerStats.findMany({ where: { userId: { in: session.playerIds } } });
  const newRatings = engine.updateElo(
    session.playerIds.map(pid => ({
      id: pid, rating: stats.find(s => s.userId === pid)?.rating || 1000,
    })),
    winnerId  // null = draw
  );
  for (const [pid, rating] of Object.entries(newRatings)) {
    await prisma.playerStats.update({ where: { userId: pid }, data: { rating } });
  }

  await prisma.gameRoom.update({ where: { id: session.roomId }, data: { status: 'finished' } });

  global._io?.to(`room:${session.roomId}`).emit('chess:gameover', {
    roomCode: session.roomCode, winnerId, reason, newRatings,
  });
}

module.exports = { startGame, broadcastState, finishGame, sessions };
