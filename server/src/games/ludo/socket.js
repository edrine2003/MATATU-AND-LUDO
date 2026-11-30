const prisma = require('../../db');
const engine = require('./engine');
const manager = require('./manager');

async function register(socket) {
  const userId = socket.user.id;

  function rejectWithView(message, session) {
    socket.emit('ludo:error', { message });
    if (session?.playerIds.includes(userId)) {
      socket.emit('ludo:state', {
        roomCode: session.roomCode,
        view: engine.viewFor(session.state, userId),
      });
    }
  }

  socket.on('ludo:start', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({
      where: { code: roomCode },
      include: { members: true },
    });
    if (!room) return socket.emit('ludo:error', { message: 'Room not found' });
    if (room.gameType !== 'ludo') return socket.emit('ludo:error', { message: 'Not a Ludo room' });
    if (room.createdById !== userId) return socket.emit('ludo:error', { message: 'Only the host can start' });
    if (room.members.some(m => !m.isReady)) return socket.emit('ludo:error', { message: 'All players must be ready' });

    const { session, error } = await manager.startGame(roomCode);
    if (error) return socket.emit('ludo:error', { message: error });

    for (const pid of session.playerIds) global._io.socketsJoin(`user:${pid}`);

    global._io.to(`room:${session.roomId}`).emit('ludo:starting', {
      roomCode, playerIds: session.playerIds,
      colorOf: session.state.colorOf,
      startingPlayerId: engine.currentPlayer(session.state),
    });
    manager.broadcastState(session);
  });

  socket.on('ludo:rejoin', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    socket.join(`room:${room.id}`);
    socket.join(`user:${userId}`);
    const session = manager.sessions.get(room.id);
    if (!session) {
      const match = await prisma.match.findUnique({ where: { roomId: room.id } });
      if (match?.status === 'finished') return socket.emit('ludo:gameover', { roomCode, reason: 'already_finished' });
      return;
    }
    if (session.playerIds.includes(userId)) {
      socket.emit('ludo:state', { roomCode, view: engine.viewFor(session.state, userId) });
    }
  });

  socket.on('ludo:roll', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return rejectWithView('No active game', null);

    const result = engine.rollDiceAction(session.state, userId);
    if (result.error) return rejectWithView(result.error, session);

    await saveState(session);
    manager.broadcastState(session);
  });

  socket.on('ludo:move', async ({ roomCode, pieceIndex }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return rejectWithView('No active game', null);

    const result = engine.movePiece(session.state, userId, pieceIndex);
    if (result.error) return rejectWithView(result.error, session);

    await saveState(session);

    if (session.state.winner) {
      manager.broadcastState(session);
      await manager.finishGame(session, session.state.winner, 'win');
      return;
    }
    manager.broadcastState(session);
  });

  socket.on('ludo:forfeit', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session || !session.playerIds.includes(userId)) return;

    const remaining = session.playerIds.filter(p => p !== userId);
    if (!remaining.length) return;
    session.state.winner = remaining[0];
    session.state.log.push(`${userId} forfeited.`);
    manager.broadcastState(session);
    await manager.finishGame(session, remaining[0], 'forfeit');
  });
}

async function saveState(session) {
  await prisma.match.update({
    where: { id: session.matchId },
    data: { gameState: JSON.stringify(session.state) },
  });
}

module.exports = { register };
