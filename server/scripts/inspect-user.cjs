const { PrismaClient } = require('@prisma/client')
const p = new PrismaClient()

async function main() {
  const users = await p.user.findMany({
    where: { createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) } },
    include: {
      stats: true,
      matchParticipations: { include: { match: true } },
    },
  })
  for (const u of users) {
    console.log(u.username, '| wins:', u.stats?.matatuWins, '| losses:', u.stats?.matatuLosses, '| rating:', u.stats?.rating, '| matches played:', u.matchParticipations.length)
    for (const mp of u.matchParticipations) {
      console.log('   match', mp.matchId.slice(-6), 'status:', mp.match.status, 'winner:', mp.isWinner)
    }
  }
}

main().finally(() => p.$disconnect())
