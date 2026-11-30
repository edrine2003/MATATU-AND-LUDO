/**
 * Registers all Matatu game socket events on a connected socket.
 * Called from the main socket init for every connection.
 */
const prisma = require('../../db');
const engine = require('./engine');
const manager = require('./manager');

async function register(socket) {
  const userId = socket.user.id;

  // Send an error AND immediately refresh the player's view so their state stays current
  function rejectWithView(message, session) {
    socket.emit('matatu:error', { message });
    if (session && session.playerIds.includes(userId)) {
      const view = engine.viewFor(session.state, userId);
      socket.emit('matatu:state', { roomCode: session.roomCode, view });
    }
  }

  // ── matatu:start ───────────────────────────────────────────────────────────
  // The host calls this to start the game once everyone is ready.
  socket.on('matatu:start', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({
      where: { code: roomCode },
      include: { members: { include: { user: true } } },
    });
    if (!room) return socket.emit('matatu:error', { message: 'Room not found' });
    if (room.gameType !== 'matatu') return socket.emit('matatu:error', { message: 'Not a Matatu room' });
    if (room.createdById !== userId) return socket.emit('matatu:error', { message: 'Only the host can start the game' });

    const notReady = room.members.filter((m) => !m.isReady);
    if (notReady.length > 0) return socket.emit('matatu:error', { message: 'All players must be ready first' });

    const { session, error } = await manager.startGame(roomCode);
    if (error) return socket.emit('matatu:error', { message: error });

    // Join all players to their personal user channel for private state delivery
    for (const pid of session.playerIds) {
      global._io.socketsJoin(`user:${pid}`, `room:${session.roomId}`);
    }

    // Notify everyone the game is starting
    global._io.to(`room:${session.roomId}`).emit('matatu:starting', {
      roomCode,
      playerIds: session.playerIds,
      startingPlayerId: engine.currentPlayer(session.state),
    });

    // Deliver initial per-player views
    manager.broadcastState(session);
  });

  // ── matatu:rejoin ──────────────────────────────────────────────────────────
  // Player reconnecting mid-game: re-subscribe to room and get current state.
  socket.on('matatu:rejoin', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;

    socket.join(`room:${room.id}`);
    socket.join(`user:${userId}`);

    const session = manager.sessions.get(room.id);
    if (!session) {
      // Game may have ended; look up DB match
      const match = await prisma.match.findUnique({ where: { roomId: room.id } });
      if (match && match.status === 'finished') {
        return socket.emit('matatu:gameover', { roomCode, reason: 'already_finished' });
      }
      return socket.emit('matatu:error', { message: 'No active game found' });
    }

    if (!session.playerIds.includes(userId)) return;
    const view = engine.viewFor(session.state, userId);
    socket.emit('matatu:state', { roomCode, view });
  });

  // ── matatu:beginTurn ───────────────────────────────────────────────────────
  // Client signals they are ready to start their turn
  // (server resolves any pending penalties from J/K).
  socket.on('matatu:beginTurn', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return socket.emit('matatu:error', { message: 'No active game' });
    if (!session.playerIds.includes(userId)) return;

    const result = engine.beginTurn(session.state, userId);
    if (result.error) return rejectWithView(result.error, session);

    await saveState(session);
    manager.broadcastState(session);
  });

  // ── matatu:play ────────────────────────────────────────────────────────────
  socket.on('matatu:play', async ({ roomCode, card, suitChoice }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return rejectWithView('No active game', session);
    if (!session.playerIds.includes(userId)) return rejectWithView('You are not in this game', session);

    const result = engine.playCard(session.state, userId, card, suitChoice);
    if (result.error) return rejectWithView(result.error, session);

    await saveState(session);

    if (session.state.winner) {
      manager.broadcastState(session);
      await manager.finishGame(session, session.state.winner, 'win');
      return;
    }

    manager.broadcastState(session);
  });

  // ── matatu:chooseSuit ──────────────────────────────────────────────────────
  socket.on('matatu:chooseSuit', async ({ roomCode, suit }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return;

    const result = engine.chooseSuit(session.state, userId, suit);
    if (result.error) return rejectWithView(result.error, session);

    await saveState(session);
    manager.broadcastState(session);
  });

  // ── matatu:draw ────────────────────────────────────────────────────────────
  socket.on('matatu:draw', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return socket.emit('matatu:error', { message: 'No active game' });

    const result = engine.drawCard(session.state, userId);
    if (result.error) return rejectWithView(result.error, session);

    await saveState(session);
    manager.broadcastState(session);
  });

  // ── matatu:forfeit ─────────────────────────────────────────────────────────
  socket.on('matatu:forfeit', async ({ roomCode }) => {
    const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
    if (!room) return;
    const session = manager.sessions.get(room.id);
    if (!session) return;
    if (!session.playerIds.includes(userId)) return;

    // Pick the opponent with the fewest cards as winner
    const remaining = session.playerIds.filter((p) => p !== userId);
    if (remaining.length === 0) return;
    // Award win to the first remaining player (could be refined with rankings later)
    const winnerId = remaining[0];
    session.state.winner = winnerId;
    session.state.log.push(`${userId} forfeited. ${winnerId} wins!`);
    manager.broadcastState(session);
    await manager.finishGame(session, winnerId, 'forfeit');
  });
}

async function saveState(session) {
  await prisma.match.update({
    where: { id: session.matchId },
    data: { gameState: JSON.stringify(session.state) },
  });
}

module.exports = { register };
