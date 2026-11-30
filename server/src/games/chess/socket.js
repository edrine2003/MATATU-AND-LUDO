const prisma = require('../../db');
const engine = require('./engine');
const manager = require('./manager');

async function register(socket) {
  const userId = socket.user.id;

  function rejectWithView(message, session) {
    socket.emit('chess:error', { message });
    if (session?.playerIds.includes(userId)) {
      socket.emit('chess:state', {
        roomCode: session.roomCode,
        view: engine.viewFor(session.state, userId),
      });
    }
  }

  socket.on('chess:start', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({
      where: { code: roomCode },
      include: { members: true },
    });
    if (!room) return socket.emit('chess:error', { message: 'Room not found' });
    if (room.gameType !== 'chess') return socket.emit('chess:error', { message: 'Not a Chess room' });
    if (room.createdById !== userId) return socket.emit('chess:error', { message: 'Only the host can start' });
    if (room.members.some(m => !m.isReady)) return socket.emit('chess:error', { message: 'All players must be ready' });

    const { session, error } = await manager.startGame(roomCode);
    if (error) return socket.emit('chess:error', { message: error });

    for (const pid of session.playerIds) global._io.socketsJoin(`user:${pid}`);

    global._io.to(`room:${session.roomId}`).emit('chess:starting', {
      roomCode,
      whiteId: session.state.whiteId,
      blackId: session.state.blackId,
    });
    manager.broadcastState(session);
  });

  socket.on('chess:rejoin', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    socket.join(`room:${room.id}`);
    socket.join(`user:${userId}`);
    const session = manager.sessions.get(room.id);
    if (!session) {
      const match = await prisma.match.findUnique({ where: { roomId: room.id } });
      if (match?.status === 'finished') return socket.emit('chess:gameover', { roomCode, reason: 'already_finished' });
      return;
    }
    if (session.playerIds.includes(userId)) {
      socket.emit('chess:state', { roomCode, view: engine.viewFor(session.state, userId) });
    }
  });

  socket.on('chess:move', async ({ roomCode, move }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return rejectWithView('No active game', null);

    const result = engine.makeMove(session.state, userId, move);
    if (result.error) return rejectWithView(result.error, session);

    await saveState(session);

    const s = session.state;
    if (s.status !== 'active') {
      manager.broadcastState(session);
      await manager.finishGame(session, s.winner, s.status);
      return;
    }    manager.broadcastState(session);
  });

  socket.on('chess:resign', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return;

    const result = engine.resign(session.state, userId);
    if (result.error) return socket.emit('chess:error', { message: result.error });

    await saveState(session);
    manager.broadcastState(session);
    await manager.finishGame(session, session.state.winner, 'resigned');
  });

  socket.on('chess:offerDraw', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return;

    const result = engine.offerDraw(session.state, userId);
    if (result.error) return socket.emit('chess:error', { message: result.error });

    await saveState(session);
    manager.broadcastState(session);
  });

  socket.on('chess:respondDraw', async ({ roomCode, accept }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return;

    const result = accept
      ? engine.acceptDraw(session.state, userId)
      : engine.declineDraw(session.state, userId);

    if (result.error) return socket.emit('chess:error', { message: result.error });

    await saveState(session);

    if (session.state.status === 'draw') {
      manager.broadcastState(session);
      await manager.finishGame(session, null, 'draw');
      return;
    }
    manager.broadcastState(session);
  });
}

async function saveState(session) {
  await prisma.match.update({
    where: { id: session.matchId },
    data: { gameState: JSON.stringify(session.state) },
  });
}

module.exports = { register };
