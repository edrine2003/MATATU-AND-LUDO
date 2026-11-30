/**
 * LudoGame.jsx — full Ludo board game UI
 */
import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import useAuthStore from '../store/authStore'
import { getSocket } from '../lib/socket'
import api from '../lib/api'
import { toast } from '../store/uiStore'
import LudoBoard from '../components/LudoBoard'
import SpectatorBanner from '../components/SpectatorBanner'
import InGameChat from '../components/InGameChat'

// ─── constants ────────────────────────────────────────────────────────────────
const COLOR_STYLE = {
  red:    { bg: '#ef4444', light: '#fca5a5', text: '#fff' },
  green:  { bg: '#22c55e', light: '#86efac', text: '#fff' },
  yellow: { bg: '#eab308', light: '#fde047', text: '#000' },
  blue:   { bg: '#3b82f6', light: '#93c5fd', text: '#fff' },
}
const EMOJI_FOR = { red: '🔴', green: '🟢', yellow: '🟡', blue: '🔵' }
const HOME_POS = 999

// ─── Board rendering ──────────────────────────────────────────────────────────
// 15×15 Ludo grid. We render a simplified visual representation.
// Each cell shows pieces by position mapping.

function PieceDot({ color, size = 14, onClick, highlighted }) {
  const s = COLOR_STYLE[color] || COLOR_STYLE.red
  return (
    <div
      onClick={onClick}
      style={{
        width: size, height: size,
        borderRadius: '50%',
        background: s.bg,
        border: highlighted ? '2px solid #f59e0b' : `1.5px solid ${s.light}`,
        cursor: onClick ? 'pointer' : 'default',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        transition: 'transform 150ms',
        transform: highlighted ? 'scale(1.3)' : 'scale(1)',
      }}
    />
  )
}

function YardBox({ color, pieces, myColor, availableMoves, onMove }) {
  const s = COLOR_STYLE[color]
  return (
    <div style={{
      background: s.bg + '33',
      border: `2px solid ${s.bg}`,
      borderRadius: 10,
      padding: '0.5rem',
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: 6,
      width: 72, height: 72,
    }}>
      {pieces.map((pos, i) => {
        const inYard = pos === -1
        if (!inYard) return <div key={i} style={{ width: 20, height: 20 }} />
        const movable = myColor === color && availableMoves.some(m => m.pieceIndex === i)
        return (
          <PieceDot key={i} color={color} size={20}
            highlighted={movable}
            onClick={movable ? () => onMove(i) : undefined}
          />
        )
      })}
    </div>
  )
}

// Simplified board: show a 15×15 grid concept with key positions labeled
// For a real Ludo board we'd use SVG; here we render a track-style view
function BoardTrack({ pieces, colorOf, myId, availableMoves, onMove }) {
  const piecesOnTrack = []
  for (const [playerId, color] of Object.entries(colorOf)) {
    const pp = pieces[color]
    pp.forEach((pos, i) => {
      if (pos !== -1 && pos !== HOME_POS) {
        const movable = playerId === myId && availableMoves.some(m => m.pieceIndex === i)
        piecesOnTrack.push({ pos, color, pieceIndex: i, movable, playerId })
      }
    })
  }

  // Show a simple scrollable track (52 squares + home stretches)
  return (
    <div style={{ overflowX: 'auto', paddingBottom: '0.5rem' }}>
      <div style={{ display: 'flex', gap: 4, minWidth: 'max-content' }}>
        {Array.from({ length: 52 }, (_, sq) => {
          const here = piecesOnTrack.filter(p => p.pos === sq)
          const isSafe = [0,8,13,21,26,34,39,47].includes(sq)
          return (
            <div key={sq} style={{
              width: 32, height: 48,
              borderRadius: 6,
              border: `1.5px solid ${isSafe ? '#f59e0b' : '#2a3a55'}`,
              background: isSafe ? 'rgba(245,158,11,.1)' : '#111827',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              position: 'relative',
              flexShrink: 0,
            }}>
              <span style={{ fontSize: '0.5rem', color: '#475569', position: 'absolute', top: 2 }}>{sq}</span>
              {here.map((p, idx) => (
                <PieceDot key={idx} color={p.color} size={12}
                  highlighted={p.movable}
                  onClick={p.movable ? () => onMove(p.pieceIndex) : undefined}
                />
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── GameOver overlay ─────────────────────────────────────────────────────────
function GameOver({ result, myId, navigate, roomCode }) {
  const isWinner = result.winnerId === myId
  return (
    <div className="overlay">
      <div className="modal" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '3rem' }}>{isWinner ? '🏆' : '💀'}</div>
        <h2 style={{ color: isWinner ? 'var(--gold)' : 'var(--red)', margin: '0.5rem 0' }}>
          {isWinner ? 'You Win!' : 'You Lost'}
        </h2>
        {result.newRatings?.[myId] && (
          <div className="badge badge-gold" style={{ marginBottom: '1rem' }}>
            New rating: {result.newRatings[myId]}
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={() => navigate(`/room/${roomCode}`)}>Rematch</button>
          <button className="btn btn-ghost" onClick={() => navigate('/lobby')}>Lobby</button>
        </div>
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function LudoGame() {
  const { code } = useParams()
  const me = useAuthStore(s => s.user)
  const navigate = useNavigate()

  const [view, setView] = useState(null)
  const [gameResult, setGameResult] = useState(null)
  const logEndRef = useRef(null)

  const { data: roomData } = useQuery({
    queryKey: ['room', code],
    queryFn: () => api.get(`/rooms/${code}`),
  })
  const room = roomData?.room
  const users = {}
  room?.members?.forEach(m => { users[m.id] = m })

  const socket = getSocket()
  const myColor = view?.colorOf?.[me?.id]
  const isMyTurn = view?.turnPlayerId === me?.id

  useEffect(() => {
    if (!socket) return
    socket.emit('ludo:rejoin', { roomCode: code })
    const onState = ({ view: v }) => { if (v) setView(v) }
    const onGameover = g => setGameResult(g)
    const onErr = e => toast.error(e.message)
    socket.on('ludo:state', onState)
    socket.on('ludo:gameover', onGameover)
    socket.on('ludo:error', onErr)
    return () => {
      socket.off('ludo:state', onState)
      socket.off('ludo:gameover', onGameover)
      socket.off('ludo:error', onErr)
    }
  }, [socket, code])

  useEffect(() => { logEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [view?.log])

  const handleStart = () => socket?.emit('ludo:start', { roomCode: code })
  const handleRoll  = () => socket?.emit('ludo:roll',  { roomCode: code })
  const handleMove  = (pieceIndex) => socket?.emit('ludo:move', { roomCode: code, pieceIndex })
  const handleForfeit = () => {
    if (window.confirm('Forfeit this game?')) socket?.emit('ludo:forfeit', { roomCode: code })
  }

  if (!view && !gameResult) {
    return (
      <div className="page flex-center flex-col gap-lg" style={{ minHeight: 'calc(100dvh - 60px)' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '3rem' }}>🎲</div>
          <h2>Ludo</h2>
          <p className="text-secondary">Waiting for the host to start…</p>
          {room?.isHost && (
            <button className="btn btn-primary btn-lg" style={{ marginTop: '1.5rem' }} onClick={handleStart}>
              ▶ Start Game
            </button>
          )}
          <div style={{ marginTop: '1rem' }}>
            <Link to={`/room/${code}`} className="btn btn-ghost btn-sm">← Back to Room</Link>
          </div>
        </div>
      </div>
    )
  }

  const availableMoves = view?.availableMoves || []
  const canRoll = isMyTurn && view?.dice === null
  const canMove = isMyTurn && view?.dice !== null && availableMoves.length > 0
  const isSpectator = view && !Object.values(view.colorOf || {}).some(
    (_, i) => Object.keys(view.colorOf)[i] === me?.id
  ) && !view.playerIds?.includes(me?.id)

  return (
    <div style={{ minHeight: '100dvh', background: '#080c14', display: 'flex', flexDirection: 'column' }}>
      {gameResult && <GameOver result={gameResult} myId={me?.id} navigate={navigate} roomCode={code} />}

      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', borderBottom: '1px solid #1a2235', background: 'rgba(8,12,20,.95)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '1.2rem' }}>🎲</span>
          <span style={{ fontWeight: 700, color: 'var(--gold)' }}>Ludo</span>
          <span className="badge badge-muted text-xs">{code}</span>
          {myColor && (
            <span className="badge" style={{ background: COLOR_STYLE[myColor]?.bg + '33', color: COLOR_STYLE[myColor]?.bg }}>
              {myColor.toUpperCase()}
            </span>
          )}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={handleForfeit}>Forfeit</button>
      </div>

      {isSpectator && (
        <div style={{ padding: '0.5rem 1rem', flexShrink: 0 }}>
          <SpectatorBanner />
        </div>
      )}

      {/* Players */}
      <div style={{ display: 'flex', gap: '0.5rem', padding: '0.75rem 1rem', borderBottom: '1px solid #1a2235', flexShrink: 0, overflowX: 'auto' }}>
        {view?.playerIds?.map(pid => {
          const color = view.colorOf[pid]
          const s = COLOR_STYLE[color]
          const isActive = view.turnPlayerId === pid
          const pieces = view.pieces?.[color] || []
          const homeCount = pieces.filter(p => p === HOME_POS).length
          return (
            <div key={pid} style={{
              padding: '0.5rem 0.75rem',
              borderRadius: 10,
              background: isActive ? s.bg + '22' : 'transparent',
              border: `1.5px solid ${isActive ? s.bg : '#2a3a55'}`,
              minWidth: 90,
              textAlign: 'center',
              transition: 'all 250ms',
            }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: isActive ? s.bg : '#94a3b8' }}>
                {users[pid]?.username || pid.slice(-4)}
              </div>
              <div style={{ fontSize: '0.65rem', color: '#64748b' }}>{EMOJI_FOR[color]} {homeCount}/4 home</div>
            </div>
          )
        })}
      </div>

      {/* SVG Board — full 15×15 Ludo board */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.5rem', overflowY: 'auto' }}>
        {view && (
          <LudoBoard
            pieces={view.pieces}
            colorOf={view.colorOf}
            myId={me?.id}
            availableMoves={isMyTurn ? view.availableMoves || [] : []}
            onMove={handleMove}
            isMyTurn={isMyTurn}
          />
        )}
      </div>

      {/* Log */}
      <div style={{ height: 44, overflowY: 'auto', padding: '0 1rem', borderTop: '1px solid #1a2235', background: '#0b0f1a', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', flexShrink: 0 }}>
        {(view?.log || []).slice(-3).map((l, i) => (
          <p key={i} style={{ fontSize: '0.68rem', color: '#64748b', lineHeight: 1.5 }}>{l}</p>
        ))}
        <div ref={logEndRef} />
      </div>

      {/* Controls */}
      <div style={{ borderTop: '1px solid #1a2235', background: 'rgba(8,12,20,.98)', padding: '0.75rem 1rem', flexShrink: 0 }}>
        {isMyTurn ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {canRoll && (
              <button className="btn btn-primary" onClick={handleRoll}>
                🎲 Roll Dice
              </button>
            )}
            {view?.dice !== null && (
              <div style={{
                padding: '0.5rem 1rem',
                background: '#1a2235',
                borderRadius: 8,
                fontSize: '1.5rem',
                fontWeight: 800,
                color: 'var(--gold)',
                border: '1.5px solid var(--border)',
              }}>
                {view.dice}
              </div>
            )}
            {canMove && (
              <span style={{ fontSize: '0.8rem', color: '#10b981' }}>
                ✅ Click a highlighted piece to move
              </span>
            )}
            {view?.dice !== null && !canMove && (
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>No valid moves for this roll</span>
            )}
            {view?.bonusRoll && (
              <span className="badge badge-gold">🎲 Bonus roll!</span>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
              Waiting for {users[view?.turnPlayerId]?.username || '…'} to roll…
            </span>
            {view?.dice && (
              <span style={{ color: 'var(--gold)', fontWeight: 700 }}>Rolled: {view.dice}</span>
            )}
          </div>
        )}
      </div>

      {/* Floating chat button */}
      <InGameChat roomCode={code} users={users} />
    </div>
  )
}
