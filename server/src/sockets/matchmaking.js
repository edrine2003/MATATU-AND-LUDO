const prisma = require('../db');
const { avatarFor } = require('../utils/serialize');

// gameType -> Map<userId, { socket, joinedAt }>
const queues = new Map();

function roomCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function serializeRoom(room) {
  return {
    id: room.id,
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    isPrivate: false,
    maxPlayers: room.maxPlayers,
    createdBy: room.createdBy.username,
    isHost: false,
    isMatchmade: true,
    members: room.members.map((m) => ({
      id: m.userId,
      username: m.user.username,
      avatar: avatarFor(m.user.avatarIndex),
      isReady: m.isReady,
    })),
    isFull: true,
  };
}

function startMatchmaking(socket, gameType) {
  if (!['matatu', 'ludo', 'chess'].includes(gameType)) return;
  if (!queues.has(gameType)) queues.set(gameType, new Map());
  const queue = queues.get(gameType);

  const userId = socket.user.id;
  // Already in any queue with this socket? Remove first.
  removeFromAll(socket);

  // Look for an opponent waiting
  for (const [otherId, entry] of queue.entries()) {
    if (otherId !== userId) {
      queue.delete(otherId);
      createMatch(socket, entry.socket, gameType);
      return;
    }
  }

  queue.set(userId, { socket, joinedAt: Date.now() });
  socket.emit('matchmaking:waiting', {
    gameType,
    queueSize: queue.size,
  });
}

function createMatch(socketA, socketB, gameType) {
  Promise.resolve()
    .then(async () => {
      let code;
      while (true) {
        code = roomCode();
        const existing = await prisma.gameRoom.findUnique({ where: { code } });
        if (!existing) break;
      }

      const room = await prisma.gameRoom.create({
        data: {
          code,
          gameType,
          isPrivate: false,
          maxPlayers: 2,
          createdById: socketA.user.id,
          status: 'in_progress',
          members: {
            create: [
              { userId: socketA.user.id },
              { userId: socketB.user.id },
            ],
          },
          match: {
            create: {
              gameType,
              players: {
                create: [
                  { userId: socketA.user.id },
                  { userId: socketB.user.id },
                ],
              },
            },
          },
        },
        include: { members: { include: { user: true } }, createdBy: true },
      });

      for (const s of [socketA, socketB]) {
        s.join(`room:${room.id}`);
        s.emit('matchmaking:matched', { room: serializeRoom(room) });
      }
    })
    .catch((err) => {
      console.error('matchmaking error', err);
      socketA.emit('matchmaking:error', { error: 'Matchmaking failed' });
      socketB.emit('matchmaking:error', { error: 'Matchmaking failed' });
    });
}

function removeFromAll(socket) {
  for (const queue of queues.values()) {
    queue.delete(socket.user.id);
  }
}

function leaveQueue(socket) {
  removeFromAll(socket);
}

module.exports = { startMatchmaking, leaveQueue };
