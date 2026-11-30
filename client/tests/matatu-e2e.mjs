/**
 * Matatu end-to-end test.
 * Run: node tests/matatu-e2e.mjs
 */
import { io } from 'socket.io-client'

const API = 'http://localhost:4000/api'
const WS  = 'http://localhost:4000'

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

function mkSocket(token) {
  return new Promise((res, rej) => {
    const s = io(WS, { auth: { token }, transports: ['websocket'] })
    s.once('connect', () => res(s))
    s.once('connect_error', rej)
    setTimeout(() => rej(new Error('socket timeout')), 8000)
  })
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

function bestSuit(hand) {
  const sc = {}
  for (const c of hand) sc[c.suit] = (sc[c.suit] || 0) + 1
  return Object.entries(sc).sort((a, b) => b[1] - a[1])[0]?.[0] || '♠'
}

// Wait for the next matatu:state view on a socket, with timeout
function nextView(socket, timeout = 4000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { socket.off('matatu:state', h); rej(null) }, timeout)
    function h({ view }) {
      if (!view) return
      clearTimeout(t)
      socket.off('matatu:state', h)
      res(view)
    }
    socket.on('matatu:state', h)
  })
}

// ─── setup ────────────────────────────────────────────────────────────────────
console.log('\n🧪 Matatu E2E Test\n')
const sfx = Date.now().toString(36)

const u1 = await rest('/auth/register', {
  method: 'POST',
  body: { email: `p1${sfx}@t.ug`, username: `P1${sfx}`, password: 'password123', avatarIndex: 0 },
})
const u2 = await rest('/auth/register', {
  method: 'POST',
  body: { email: `p2${sfx}@t.ug`, username: `P2${sfx}`, password: 'password123', avatarIndex: 3 },
})
ok(`users: ${u1.user.username} vs ${u2.user.username}`)

const { room } = await rest('/rooms', {
  method: 'POST', token: u1.token,
  body: { gameType: 'matatu', isPrivate: true, maxPlayers: 2 },
})
ok(`room: ${room.code}`)

await rest(`/rooms/join/${room.code}`, { method: 'POST', token: u2.token })
await rest(`/rooms/${room.code}/ready`, { method: 'PATCH', token: u1.token })
await rest(`/rooms/${room.code}/ready`, { method: 'PATCH', token: u2.token })
ok('both ready')

const s1 = await mkSocket(u1.token)
const s2 = await mkSocket(u2.token)
ok('sockets connected')

const id1 = u1.user.id, id2 = u2.user.id

// Latest confirmed view per player
let V1 = null, V2 = null
let gameover = null

s1.on('matatu:state', ({ view }) => { if (view) V1 = view })
s2.on('matatu:state', ({ view }) => { if (view) V2 = view })
s1.on('matatu:gameover', g => { gameover = g })
s2.on('matatu:gameover', g => { gameover = g })
s1.on('matatu:error', e => console.log('  ⚡ s1 err:', e.message))
s2.on('matatu:error', e => console.log('  ⚡ s2 err:', e.message))

s1.emit('room:join', { roomCode: room.code })
s2.emit('room:join', { roomCode: room.code })
await sleep(400)

// Start game and wait for initial views
s1.emit('matatu:start', { roomCode: room.code })
for (let i = 0; i < 80; i++) {
  if (V1 && V2) break
  await sleep(100)
}
if (!V1 || !V2) fail('initial views not received')
ok(`initial hands — u1: ${V1.yourHand.length} cards, u2: ${V2.yourHand.length} cards`)

// ─── fully sequential game driver ────────────────────────────────────────────
/*
 * Drive ONE half-turn at a time:
 *   1. figure out whose turn it is from the latest views
 *   2. emit exactly one action on the right socket
 *   3. await the state update that confirms it was processed
 *   4. if error or timeout, skip and retry
 *
 * "beginTurn" is part of the protocol for each turn start (handles penalties).
 * We do it once per turn, then immediately play/draw.
 */

const MAX = 1200
let turns = 0
let didBeginTurn = false  // has the current player already called beginTurn?
let lastTurnPid = null    // detect when the turn changed

while (!gameover && turns < MAX) {
  turns++

  const anyV = V1 || V2
  if (!anyV) { await sleep(100); continue }
  if (anyV.winner || gameover) break

  // Always re-derive from latest view after any await
  const turnPid = anyV.turnPlayerId
  const mySocket = turnPid === id1 ? s1 : s2
  const myV = turnPid === id1 ? V1 : V2
  if (!myV) { await sleep(100); continue }
  if (myV.winner) break

  // Did the turn change? Reset beginTurn flag
  if (turnPid !== lastTurnPid) {
    didBeginTurn = false
    lastTurnPid = turnPid
  }

  // ── Handle suit pick ──
  if (myV.awaitingSuitPick) {
    const suit = bestSuit(myV.yourHand)
    const nv = nextView(mySocket)
    mySocket.emit('matatu:chooseSuit', { roomCode: room.code, suit })
    const v = await nv.catch(() => null)
    if (turnPid === id1) V1 = v || V1
    else V2 = v || V2
    didBeginTurn = false
    continue
  }

  // ── beginTurn (once per turn) ──
  if (!didBeginTurn) {
    const nv = nextView(mySocket)
    mySocket.emit('matatu:beginTurn', { roomCode: room.code })
    const v = await nv.catch(() => null)
    didBeginTurn = true

    if (v) {
      if (turnPid === id1) V1 = v; else V2 = v
      if (v.winner) break
      // Turn may have advanced (skip)
      if (v.turnPlayerId !== turnPid) {
        lastTurnPid = null // force didBeginTurn reset on next iteration
        didBeginTurn = false
      }
    }
    continue
  }

  // ── Play or draw ──
  const cv = turnPid === id1 ? V1 : V2
  if (!cv) { await sleep(100); continue }
  if (cv.awaitingSuitPick) { didBeginTurn = false; continue } // shouldn't happen

  const playable = cv.yourHand.filter(c =>
    c.rank === '8' || c.rank === cv.activeRank || c.suit === cv.activeSuit
  )

  const nv = nextView(mySocket)

  if (playable.length > 0) {
    const card = playable[0]
    const suitChoice = card.rank === '8' ? bestSuit(cv.yourHand) : undefined
    mySocket.emit('matatu:play', { roomCode: room.code, card, ...(suitChoice ? { suitChoice } : {}) })
  } else {
    mySocket.emit('matatu:draw', { roomCode: room.code })
  }

  const v = await nv.catch(() => null)
  if (v) {
    if (turnPid === id1) V1 = v; else V2 = v
    if (v.winner) break
  }
  didBeginTurn = false // next iteration starts next turn
}

// ─── wait for gameover event ──────────────────────────────────────────────────
for (let i = 0; i < 60; i++) {
  if (gameover) break
  await sleep(100)
}

const finalV = V1?.winner ? V1 : V2?.winner ? V2 : null
if (!finalV && !gameover) {
  console.log('  v1:', JSON.stringify({ t: V1?.turnPlayerId?.slice(-4), h: V1?.yourHand?.length, w: V1?.winner, l: V1?.log?.slice(-2) }))
  console.log('  v2:', JSON.stringify({ t: V2?.turnPlayerId?.slice(-4), h: V2?.yourHand?.length, w: V2?.winner, l: V2?.log?.slice(-2) }))
  fail(`no winner after ${turns} turns`)
}

const wid = finalV?.winner || gameover?.winnerId
const winName = wid === id1 ? u1.user.username : u2.user.username
ok(`game over — winner: ${winName} (${turns} turns)`)
if (!gameover) fail('gameover event not received')
ok(`gameover — ${gameover.reason}, ratings: ${JSON.stringify(gameover.newRatings)}`)

// ─── DB verification ──────────────────────────────────────────────────────────
await sleep(600)
const p1Final = await rest('/users/me', { token: u1.token })
const p2Final = await rest('/users/me', { token: u2.token })

const wStats = wid === id1 ? p1Final.user.stats : p2Final.user.stats
const lStats = wid === id1 ? p2Final.user.stats : p1Final.user.stats

if (wStats.matatu.wins !== 1)   fail('winner matatu.wins should be 1',  JSON.stringify(wStats))
ok(`winner matatu wins: ${wStats.matatu.wins}`)
if (lStats.matatu.losses !== 1) fail('loser matatu.losses should be 1', JSON.stringify(lStats))
ok(`loser matatu losses: ${lStats.matatu.losses}`)
if (wStats.rating <= 1000)      fail('winner rating should have increased', wStats.rating)
ok(`ELO — winner: ${wStats.rating}, loser: ${lStats.rating}`)

const rem = await rest(`/rooms/${room.code}/rematch`, { method: 'POST', token: u1.token })
if (!rem.success) fail('rematch failed', JSON.stringify(rem))
ok('rematch room reset')

s1.disconnect(); s2.disconnect()
console.log('\n🎉  ALL MATATU TESTS PASSED\n')
process.exit(0)
