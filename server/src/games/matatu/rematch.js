/**
 * Rematch: resets a finished Matatu room back to waiting with all players
 * un-readied, so a new round can be started fresh.
 */
const prisma = require('../../db');

async function rematchRoom(roomCode, userId) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: roomCode },
    include: { members: true },
  });
  if (!room) return { error: 'Room not found' };
  if (room.gameType !== 'matatu') return { error: 'Only Matatu rooms can rematch for now' };
  if (room.status !== 'finished') return { error: 'Game is not finished yet' };

  const member = room.members.find((m) => m.userId === userId);
  if (!member) return { error: 'You are not in this room' };

  // Reset room to waiting, clear ready flags
  await prisma.gameRoom.update({
    where: { id: room.id },
    data: { status: 'waiting' },
  });
  await prisma.roomMember.updateMany({
    where: { roomId: room.id },
    data: { isReady: false },
  });

  // Optionally mark old match as abandoned (it's already finished)
  return { success: true }
}

module.exports = { rematchRoom };
