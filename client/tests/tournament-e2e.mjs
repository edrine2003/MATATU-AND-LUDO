/**
 * Tournament E2E test.
 * Run: node tests/tournament-e2e.mjs
 */
const API = 'http://localhost:4000/api'
const ok   = (n) => console.log(`  ✅ ${n}`)
const fail = (n, x) => { console.error(`  ❌ ${n}`, x || ''); process.exit(1) }

async function rest(path, { method = 'GET', token, body } = {}) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status}: ${d.error || r.statusText}`)
  return d
}

console.log('\n🧪 Tournament E2E Test\n')
const sfx = Date.now().toString(36)

// Register 4 players
const users = []
for (let i = 1; i <= 4; i++) {
  const u = await rest('/auth/register', {
    method: 'POST',
    body: { email: `t${i}${sfx}@t.ug`, username: `T${i}${sfx}`, password: 'password123', avatarIndex: i - 1 },
  })
  users.push(u)
}
ok(`registered 4 players: ${users.map(u => u.user.username).join(', ')}`)

const host = users[0]

// Create tournament
const { tournament: t1 } = await rest('/tournaments', {
  method: 'POST', token: host.token,
  body: { name: 'Test Cup', gameType: 'matatu', maxPlayers: 4 },
})
if (!t1.id) fail('tournament not created')
ok(`tournament created: "${t1.name}" (${t1.id.slice(-6)})`)

// Players 2–4 join
for (let i = 1; i <= 3; i++) {
  await rest(`/tournaments/${t1.id}/join`, { method: 'POST', token: users[i].token })
}
ok('3 more players joined (4 total)')

// Verify participant count
const { tournament: t2 } = await rest(`/tournaments/${t1.id}`, { token: host.token })
if (t2.participants.length !== 4) fail(`Expected 4 participants, got ${t2.participants.length}`)
ok(`4 participants confirmed`)

// Try to join when full
const extraUser = await rest('/auth/register', {
  method: 'POST',
  body: { email: `extra${sfx}@t.ug`, username: `Extra${sfx}`, password: 'password123', avatarIndex: 0 },
})
const joinFull = await fetch(`${API}/tournaments/${t1.id}/join`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${extraUser.token}` },
})
if (joinFull.ok) fail('Should not be able to join a full tournament')
ok('full tournament correctly rejects extra join')

// Start tournament (creates bracket + rooms)
const { tournament: t3 } = await rest(`/tournaments/${t1.id}/start`, {
  method: 'POST', token: host.token,
})
if (t3.status !== 'active') fail(`Expected status=active, got ${t3.status}`)
ok(`tournament started — status: ${t3.status}`)

// Verify bracket structure
const bracket = t3.bracket
if (!bracket.rounds?.length) fail('No rounds in bracket')
if (bracket.rounds[0].matches.length !== 2) fail(`Expected 2 matches in round 1, got ${bracket.rounds[0].matches.length}`)
ok(`bracket: ${bracket.rounds.length} rounds, ${bracket.rounds[0].matches.length} first-round matches`)

// Verify rooms created for active matches
const activeMatcher = bracket.rounds[0].matches.filter(m => m.status === 'active')
if (activeMatcher.length === 0) fail('No active matches with room codes')
if (!activeMatcher[0].roomCode) fail('Active match has no roomCode')
ok(`first-round rooms created: ${activeMatcher.map(m => m.roomCode).join(', ')}`)

// Record results for first round
for (const match of activeMatcher) {
  const winnerId = match.player1 // always give win to player1 for determinism
  await rest(`/tournaments/${t1.id}/result`, {
    method: 'POST', token: host.token,
    body: { matchId: match.id, winnerId },
  })
}
ok('first-round results recorded')

// Get updated tournament
const { tournament: t4 } = await rest(`/tournaments/${t1.id}`, { token: host.token })
const b2 = t4.bracket

// Should now be in round 2 (final)
if (b2.currentRound !== 1) fail(`Expected currentRound=1, got ${b2.currentRound}`)
ok(`bracket advanced to round ${b2.currentRound + 1} (final)`)

// Record final
const finalMatch = b2.rounds[1].matches[0]
if (!finalMatch) fail('No final match found')
await rest(`/tournaments/${t1.id}/result`, {
  method: 'POST', token: host.token,
  body: { matchId: finalMatch.id, winnerId: finalMatch.player1 },
})
ok('final result recorded')

// Check champion
const { tournament: t5 } = await rest(`/tournaments/${t1.id}`, { token: host.token })
if (t5.status !== 'finished') fail(`Expected finished, got ${t5.status}`)
if (!t5.champion) fail('No champion set')
ok(`tournament finished — champion: ${t5.participants.find(p => p.id === t5.champion)?.username || t5.champion}`)

// List finished tournaments
const { tournaments } = await rest('/tournaments?status=finished', { token: host.token })
const found = tournaments.find(t => t.id === t1.id)
if (!found) fail('Finished tournament not in list')
ok(`tournament appears in finished list`)

console.log('\n🎉  ALL TOURNAMENT TESTS PASSED\n')
process.exit(0)
