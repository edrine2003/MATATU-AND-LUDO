const { PrismaClient } = require('@prisma/client')
const p = new PrismaClient()
p.match.findMany({
  where: { status: 'finished' },
  include: { players: true, room: true },
}).then((ms) => {
  console.log('finished matches:', ms.length)
  ms.forEach((m) =>
    console.log(
      m.id.slice(-6),
      m.room.code,
      m.gameType,
      'players:',
      m.players.map((x) => x.userId.slice(-4) + ':winner=' + x.isWinner).join(', ')
    )
  )
}).finally(() => p.$disconnect())
