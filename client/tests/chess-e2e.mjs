/**
 * Chess E2E test: register 2 players, create room, start game,
 * play 5 moves each via socket, then one player resigns.
 * Run: node tests/chess-e2e.mjs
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
function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

console.log('\n🧪 Chess E2E Test\n')
const sfx = Date.now().toString(36)
const u1 = await rest('/auth/register', { method:'POST', body:{ email:`c1${sfx}@t.ug`, username:`C1${sfx}`, password:'password123', avatarIndex:0 } })
const u2 = await rest('/auth/register', { method:'POST', body:{ email:`c2${sfx}@t.ug`, username:`C2${sfx}`, password:'password123', avatarIndex:1 } })
ok(`users: ${u1.user.username} vs ${u2.user.username}`)

const { room } = await rest('/rooms', { method:'POST', token:u1.token, body:{ gameType:'chess', isPrivate:true, maxPlayers:2 } })
await rest(`/rooms/join/${room.code}`, { method:'POST', token:u2.token })
await rest(`/rooms/${room.code}/ready`, { method:'PATCH', token:u1.token })
await rest(`/rooms/${room.code}/ready`, { method:'PATCH', token:u2.token })
ok(`room ${room.code} ready`)

const s1 = await mkSocket(u1.token)
const s2 = await mkSocket(u2.token)
s1.emit('room:join', { roomCode: room.code })
s2.emit('room:join', { roomCode: room.code })
await sleep(400)

let V1 = null, V2 = null, gameover = null
s1.on('chess:state', ({ view }) => { if (view) V1 = view })
s2.on('chess:state', ({ view }) => { if (view) V2 = view })
s1.on('chess:gameover', g => { gameover = g })
s2.on('chess:gameover', g => { gameover = g })
s1.on('chess:error', e => console.log('  ⚡ s1:', e.message))
s2.on('chess:error', e => console.log('  ⚡ s2:', e.message))

s1.emit('chess:start', { roomCode: room.code })
for (let i = 0; i < 50; i++) { if (V1 && V2) break; await sleep(100) }
if (!V1 || !V2) fail('initial state not received')
ok(`game started — white: ${V1.whiteId === u1.user.id ? u1.user.username : u2.user.username}`)

// Scholar's mate attempt — just play legal moves, one side resigns after a few
const id1 = u1.user.id, id2 = u2.user.id

// Identify who is white
const whiteId = V1.whiteId
const blackId = V1.blackId
const ws = whiteId === id1 ? s1 : s2
const bs = whiteId === id1 ? s2 : s1
const wView = () => whiteId === id1 ? V1 : V2
const bView = () => whiteId === id1 ? V2 : V1

// Play 5 turns (10 half-moves)
const halfMoves = [
  { from: 'e2', to: 'e4' }, // white
  { from: 'e7', to: 'e5' }, // black
  { from: 'f1', to: 'c4' }, // white
  { from: 'b8', to: 'c6' }, // black
  { from: 'd1', to: 'h5' }, // white
  { from: 'g8', to: 'f6' }, // black (stops Qxf7#)
  { from: 'h5', to: 'f3' }, // white
  { from: 'f8', to: 'e7' }, // black
]

for (let i = 0; i < halfMoves.length; i++) {
  const isWhiteTurn = i % 2 === 0
  const actSocket = isWhiteTurn ? ws : bs
  const getView = isWhiteTurn ? wView : bView
  for (let w = 0; w < 30; w++) {
    const v = getView()
    if (v && v.isYourTurn) break
    await sleep(100)
  }
  actSocket.emit('chess:move', { roomCode: room.code, move: halfMoves[i] })
  await sleep(300)
}

ok(`played ${halfMoves.length} half-moves`)

// White resigns
ws.emit('chess:resign', { roomCode: room.code })
for (let i = 0; i < 50; i++) { if (gameover) break; await sleep(100) }
if (!gameover) fail('gameover not received after resign')
ok(`gameover — ${gameover.reason}, winner: ${gameover.winnerId === id1 ? u1.user.username : u2.user.username}`)
if (gameover.reason !== 'resigned') fail(`reason should be "resigned", got: ${gameover.reason}`)
ok(`reason: resigned ✓`)

// Verify DB
await sleep(500)
const p1f = await rest('/users/me', { token: u1.token })
const p2f = await rest('/users/me', { token: u2.token })
// The white player resigned so black won
const winner = gameover.winnerId === id1 ? p1f.user : p2f.user
const loser  = gameover.winnerId === id1 ? p2f.user : p1f.user
if (winner.stats.chess.wins !== 1) fail('winner chess.wins should be 1', JSON.stringify(winner.stats))
ok(`winner chess wins: ${winner.stats.chess.wins}`)
if (loser.stats.chess.losses !== 1) fail('loser chess.losses should be 1', JSON.stringify(loser.stats))
ok(`loser chess losses: ${loser.stats.chess.losses}`)
if (winner.stats.rating <= 1000) fail('winner rating should have increased')
ok(`ELO — winner: ${winner.stats.rating}, loser: ${loser.stats.rating}`)

s1.disconnect(); s2.disconnect()
console.log('\n🎉  ALL CHESS TESTS PASSED\n')
process.exit(0)
