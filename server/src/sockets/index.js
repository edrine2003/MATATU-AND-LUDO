const prisma = require('../db');
const { socketAuth } = require('../utils/auth');
const { publicUser, avatarFor } = require('../utils/serialize');
const { startMatchmaking, leaveQueue } = require('./matchmaking');
const matatuSocket = require('../games/matatu/socket');
const ludoSocket   = require('../games/ludo/socket');
const chessSocket  = require('../games/chess/socket');
const { notify }   = require('../utils/push');

// socket.id -> userId
const onlineSockets = new Map();
// userId -> Set(socket.id)
const userSockets = new Map();

function io() {
  return global._io;
}

function emitToUser(userId, event, payload) {
  const ids = userSockets.get(userId) || [];
  for (const sid of ids) global._io.to(sid).emit(event, payload);
}

function onlineUserIds() {
  return Array.from(userSockets.keys());
}

function serializeFriendship(f, forUserId) {
  const other = f.senderId === forUserId ? f.receiver : f.sender;
  return {
    id: f.id,
    status: f.status,
    direction: f.senderId === forUserId ? 'sent' : 'received',
    user: publicUser(other),
  };
}

function serializeRoom(room, currentUserId) {
  return {
    id: room.id,
    code: room.code,
    gameType: room.gameType,
    status: room.status,
    isPrivate: room.isPrivate,
    maxPlayers: room.maxPlayers,
    createdBy: { id: room.createdBy.id, username: room.createdBy.username },
    isHost: room.createdById === currentUserId,
    members: room.members.map((m) => ({
      id: m.userId,
      username: m.user.username,
      avatar: avatarFor(m.user.avatarIndex),
      isReady: m.isReady,
    })),
    isFull: room.members.length >= room.maxPlayers,
  };
}

async function loadRoom(code) {
  return prisma.gameRoom.findUnique({
    where: { code },
    include: { members: { include: { user: true } }, createdBy: true },
  });
}

function broadcastRoomState(code) {
  loadRoom(code).then((room) => {
    if (!room) return;
    global._io.to(`room:${room.id}`).emit('room:state', serializeRoom(room, null));
  });
}

function initSockets(server, corsOrigin) {
  const { Server } = require('socket.io');
  const io_ = new Server(server, {
    cors: {
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        const allowed =
          origin === corsOrigin ||
          /https:\/\/.*\.onrender\.com$/.test(origin);
        cb(allowed ? null : new Error('Socket CORS blocked'), allowed);
      },
      credentials: true,
    },
  });
  global._io = io_;

  io_.use(socketAuth);

  io_.on('connection', (socket) => {
    const userId = socket.user.id;
    onlineSockets.set(socket.id, userId);
    if (!userSockets.has(userId)) userSockets.set(userId, new Set());
    userSockets.get(userId).add(socket.id);

    // Broadcast updated presence to everyone (throttled per connect is fine)
    io_.emit('presence:online', onlineUserIds());

    // Join personal channel for private state delivery (game views)
    socket.join(`user:${userId}`);

    // ---- Friends ----
    socket.on('friends:list', async (cb) => {
      const friendships = await prisma.friendship.findMany({
        where: { OR: [{ senderId: userId }, { receiverId: userId }] },
        include: { sender: true, receiver: true },
      });
      if (typeof cb === 'function') cb(friendships.map((f) => serializeFriendship(f, userId)));
    });

    socket.on('friends:request', async ({ username }, cb) => {
      try {
        const target = await prisma.user.findUnique({ where: { username } });
        if (!target) return cb?.({ error: 'Player not found' });
        if (target.id === userId) return cb?.({ error: 'You cannot add yourself' });
        const existing = await prisma.friendship.findFirst({
          where: {
            OR: [
              { senderId: userId, receiverId: target.id },
              { senderId: target.id, receiverId: userId },
            ],
          },
        });
        if (existing) return cb?.({ error: 'Request already exists' });
        const f = await prisma.friendship.create({
          data: { senderId: userId, receiverId: target.id },
          include: { sender: true, receiver: true },
        });
        emitToUser(target.id, 'friends:newRequest', {
          friendship: serializeFriendship(f, target.id),
        });
        // Push notification to target (even if offline)
        notify.friendRequest(target.id, socket.user.username).catch(() => {});
        cb?.({ friendship: serializeFriendship(f, userId) });
      } catch (e) {
        cb?.({ error: 'Server error' });
      }
    });

    socket.on('friends:respond', async ({ friendshipId, action }, cb) => {
      const f = await prisma.friendship.findUnique({
        where: { id: friendshipId },
        include: { sender: true, receiver: true },
      });
      if (!f || f.receiverId !== userId || f.status !== 'pending') {
        return cb?.({ error: 'Cannot respond to this request' });
      }
      const updated = await prisma.friendship.update({
        where: { id: friendshipId },
        data: { status: action === 'accept' ? 'accepted' : 'rejected' },
        include: { sender: true, receiver: true },
      });
      // Notify the sender of the outcome
      emitToUser(f.senderId, 'friends:responded', {
        friendship: serializeFriendship(updated, f.senderId),
      });
      // Push notification if accepted
      if (action === 'accept') {
        notify.friendAccepted(f.senderId, socket.user.username).catch(() => {});
      }
      cb?.({ friendship: serializeFriendship(updated, userId) });
    });

    socket.on('friends:remove', async ({ friendshipId }, cb) => {
      const f = await prisma.friendship.findUnique({ where: { id: friendshipId } });
      if (!f || (f.senderId !== userId && f.receiverId !== userId)) {
        return cb?.({ error: 'Not authorised' });
      }
      await prisma.friendship.delete({ where: { id: friendshipId } });
      const other = f.senderId === userId ? f.receiverId : f.senderId;
      emitToUser(other, 'friends:removed', { friendshipId });
      cb?.({ success: true });
    });

    // ---- Private room invites ----
    socket.on('room:invite', async ({ friendId, roomCode }) => {
      const room = await loadRoom(roomCode);
      if (!room) return;
      const isMember = room.members.some((m) => m.userId === userId);
      if (!isMember) return;
      // Only invite friends
      const friendship = await prisma.friendship.findFirst({
        where: {
          status: 'accepted',
          OR: [
            { senderId: userId, receiverId: friendId },
            { senderId: friendId, receiverId: userId },
          ],
        },
      });
      if (!friendship) return;
      emitToUser(friendId, 'room:invited', {
        roomCode: room.code,
        gameType: room.gameType,
        from: publicUser(socket.user),
      });
      // Push notification for the invite
      notify.gameInvite(friendId, socket.user.username, room.gameType, room.code).catch(() => {});
    });

    // ---- Matchmaking ----
    socket.on('matchmaking:join', ({ gameType }) => {
      startMatchmaking(socket, gameType);
    });

    socket.on('matchmaking:leave', () => {
      leaveQueue(socket);
    });

    // ---- Game events ----
    matatuSocket.register(socket);
    ludoSocket.register(socket);
    chessSocket.register(socket);

    // ---- Room join / chat / ready ----
    socket.on('room:join', async ({ roomCode }) => {
      const room = await loadRoom(roomCode);
      if (!room) return;
      const isMember = room.members.some((m) => m.userId === userId);
      if (!isMember) return;
      socket.join(`room:${room.id}`);
      socket.emit('room:state', serializeRoom(room, userId));
    });

    socket.on('room:chat', async ({ roomCode, content }) => {
      const text = String(content || '').trim().slice(0, 500);
      if (!text) return;
      const room = await loadRoom(roomCode);
      if (!room) return;
      const isMember = room.members.some((m) => m.userId === userId);
      if (!isMember) return;
      const message = await prisma.chatMessage.create({
        data: { roomId: room.id, senderId: userId, content: text },
      });
      global._io.to(`room:${room.id}`).emit('room:chat', {
        id: message.id,
        sender: publicUser(socket.user),
        content: text,
        createdAt: message.createdAt,
      });
    });

    socket.on('room:ready', async ({ roomCode }) => {
      const room = await prisma.gameRoom.findUnique({ where: { code: roomCode } });
      if (!room) return;
      const member = await prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId: room.id, userId } },
      });
      if (!member) return;
      await prisma.roomMember.update({
        where: { id: member.id },
        data: { isReady: !member.isReady },
      });
      broadcastRoomState(room.code);
    });

    socket.on('disconnect', () => {
      onlineSockets.delete(socket.id);
      const set = userSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) userSockets.delete(userId);
      }
      leaveQueue(socket);
      io_.emit('presence:online', onlineUserIds());
    });
  });

  return io_;
}

module.exports = { initSockets, emitToUser, onlineUserIds };
