/**
 * ChessGame.jsx — full chess game with chessboard, move highlighting, draw offers.
 * Uses chess.js on the client for local move validation & rendering.
 */
import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import { useQuery } from '@tanstack/react-query'
import useAuthStore from '../store/authStore'
import { getSocket } from '../lib/socket'
import api from '../lib/api'
import { toast } from '../store/uiStore'
import ChessClock from '../components/ChessClock'
import SpectatorBanner from '../components/SpectatorBanner'
import InGameChat from '../components/InGameChat'

// ─── Piece glyphs ─────────────────────────────────────────────────────────────
const PIECE_UNICODE = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
}

const FILES = ['a','b','c','d','e','f','g','h']
const RANKS = [8,7,6,5,4,3,2,1]

function squareToCoords(sq) {
  const file = FILES.indexOf(sq[0])
  const rank = 8 - parseInt(sq[1])
  return { file, rank }
}

// ─── Board component ──────────────────────────────────────────────────────────
function ChessBoard({ fen, legalMoves, selectedSq, onSquareClick, flipped, lastMove, inCheck, turnColor }) {
  const chess = new Chess(fen)

  // Build legal destinations from selected square
  const legalDests = new Set()
  if (selectedSq) {
    legalMoves.filter(m => m.from === selectedSq).forEach(m => legalDests.add(m.to))
  }

  const ranks = flipped ? [...RANKS].reverse() : RANKS
  const files = flipped ? [...FILES].reverse() : FILES

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(8, 1fr)',
      border: '2px solid #2a3a55',
      borderRadius: 4,
      overflow: 'hidden',
      width: '100%',
      maxWidth: 480,
      aspectRatio: '1',
      userSelect: 'none',
    }}>
      {ranks.map(rank => files.map(file => {
        const sq = `${file}${rank}`
        const piece = chess.get(sq)
        const isDark = (FILES.indexOf(file) + rank) % 2 === 0
        const isSelected = selectedSq === sq
        const isLegalDest = legalDests.has(sq)
        const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq)
        const isKingInCheck = inCheck && piece?.type === 'k' && piece.color === turnColor

        const bg = isSelected
          ? '#f59e0b'
          : isKingInCheck
          ? '#dc2626'
          : isLastMove
          ? (isDark ? '#4a7c59' : '#7ec88e')
          : isDark
          ? '#b58863'
          : '#f0d9b5'

        return (
          <div
            key={sq}
            onClick={() => onSquareClick(sq)}
            style={{
              background: bg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              position: 'relative',
              aspectRatio: '1',
            }}
          >
            {/* Legal move dot */}
            {isLegalDest && !piece && (
              <div style={{
                width: '28%', height: '28%',
                borderRadius: '50%',
                background: 'rgba(0,0,0,0.25)',
              }} />
            )}
            {/* Legal capture ring */}
            {isLegalDest && piece && (
              <div style={{
                position: 'absolute', inset: 0,
                border: '4px solid rgba(0,0,0,0.25)',
                borderRadius: '50%',
              }} />
            )}
            {/* Piece */}
            {piece && (
              <span style={{
                fontSize: 'clamp(1.1rem, 4vw, 2rem)',
                lineHeight: 1,
                color: piece.color === 'w' ? '#fff' : '#1a1a1a',
                textShadow: piece.color === 'w'
                  ? '0 0 2px #000, 0 0 2px #000'
                  : '0 0 2px #fff, 0 0 1px #aaa',
                zIndex: 1,
              }}>
                {PIECE_UNICODE[piece.color + piece.type.toUpperCase()]}
              </span>
            )}
            {/* Rank/file labels */}
            {file === (flipped ? 'h' : 'a') && (
              <span style={{ position: 'absolute', top: 2, left: 3, fontSize: '0.55rem', color: isDark ? '#f0d9b5' : '#b58863', fontWeight: 700 }}>
                {rank}
              </span>
            )}
            {rank === (flipped ? 8 : 1) && (
              <span style={{ position: 'absolute', bottom: 2, right: 3, fontSize: '0.55rem', color: isDark ? '#f0d9b5' : '#b58863', fontWeight: 700 }}>
                {file}
              </span>
            )}
          </div>
        )
      }))}
    </div>
  )
}

// ─── Promotion picker ─────────────────────────────────────────────────────────
function PromotionPicker({ color, onPick }) {
  const pieces = ['q','r','b','n']
  const labels = { q: '♛', r: '♜', b: '♝', n: '♞' }
  const wLabels = { q: '♕', r: '♖', b: '♗', n: '♘' }
  return (
    <div className="overlay">
      <div className="modal" style={{ maxWidth: 300, textAlign: 'center' }}>
        <h3 style={{ marginBottom: '1rem' }}>Promote pawn to…</h3>
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
          {pieces.map(p => (
            <button key={p} onClick={() => onPick(p)}
              style={{
                width: 56, height: 72,
                fontSize: '2.2rem',
                borderRadius: 10,
                border: '1.5px solid #2a3a55',
                background: '#111827',
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
              onMouseEnter={e => e.currentTarget.style.borderColor = '#f59e0b'}
              onMouseLeave={e => e.currentTarget.style.borderColor = '#2a3a55'}
            >
              {color === 'w' ? wLabels[p] : labels[p]}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── GameOver overlay ─────────────────────────────────────────────────────────
function GameOver({ result, myId, navigate, roomCode }) {
  const isWinner = result.winnerId === myId
  const isDraw = !result.winnerId
  return (
    <div className="overlay">
      <div className="modal" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '3rem' }}>{isDraw ? '🤝' : isWinner ? '🏆' : '💀'}</div>
        <h2 style={{ color: isDraw ? 'var(--blue)' : isWinner ? 'var(--gold)' : 'var(--red)', margin: '0.5rem 0' }}>
          {isDraw ? 'Draw!' : isWinner ? 'You Win!' : 'You Lost'}
        </h2>
        <p className="text-secondary text-sm" style={{ marginBottom: '1rem' }}>
          {{
            checkmate: 'By checkmate',
            stalemate: 'By stalemate',
            draw: 'Mutual agreement / insufficient material',
            resigned: isWinner ? 'Opponent resigned' : 'You resigned',
          }[result.reason] || result.reason}
        </p>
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
export default function ChessGame() {
  const { code } = useParams()
  const me = useAuthStore(s => s.user)
  const navigate = useNavigate()

  const [view, setView] = useState(null)
  const [gameResult, setGameResult] = useState(null)
  const [selectedSq, setSelectedSq] = useState(null)
  const [pendingPromotion, setPendingPromotion] = useState(null)
  const [lastMove, setLastMove] = useState(null)

  const { data: roomData } = useQuery({ queryKey: ['room', code], queryFn: () => api.get(`/rooms/${code}`) })
  const room = roomData?.room
  const users = {}
  room?.members?.forEach(m => { users[m.id] = m })

  const socket = getSocket()
  const isMyTurn = view?.isYourTurn
  const myColor  = view?.yourColor
  const flipped  = myColor === 'b'

  useEffect(() => {
    if (!socket) return
    socket.emit('chess:rejoin', { roomCode: code })
    const onState = ({ view: v }) => {
      if (v) {
        setView(v)
        if (v.moveHistory?.length > 0) {
          const last = v.moveHistory[v.moveHistory.length - 1]
          setLastMove(null) // updated via full FEN
        }
      }
    }
    const onGameover = g => setGameResult(g)
    const onErr = e => toast.error(e.message)
    socket.on('chess:state', onState)
    socket.on('chess:gameover', onGameover)
    socket.on('chess:error', onErr)
    return () => {
      socket.off('chess:state', onState)
      socket.off('chess:gameover', onGameover)
      socket.off('chess:error', onErr)
    }
  }, [socket, code])

  const handleStart = () => socket?.emit('chess:start', { roomCode: code })
  const handleResign = () => { if (window.confirm('Resign?')) socket?.emit('chess:resign', { roomCode: code }) }
  const handleOfferDraw = () => socket?.emit('chess:offerDraw', { roomCode: code })
  const handleRespondDraw = (accept) => socket?.emit('chess:respondDraw', { roomCode: code, accept })

  const sendMove = useCallback((from, to, promotion) => {
    setSelectedSq(null)
    setLastMove({ from, to })
    socket?.emit('chess:move', { roomCode: code, move: { from, to, promotion } })
  }, [socket, code])

  const handleSquareClick = useCallback((sq) => {
    if (!isMyTurn || !view) return
    const legalMoves = view.legalMoves || []

    if (!selectedSq) {
      // Select own piece
      const chess = new Chess(view.fen)
      const piece = chess.get(sq)
      if (piece && piece.color === myColor) setSelectedSq(sq)
      return
    }

    // Try to move from selectedSq to sq
    const move = legalMoves.find(m => m.from === selectedSq && m.to === sq)
    if (!move) {
      // Maybe selecting a different piece
      const chess = new Chess(view.fen)
      const piece = chess.get(sq)
      if (piece && piece.color === myColor) { setSelectedSq(sq); return }
      setSelectedSq(null)
      return
    }

    // Promotion?
    if (move.flags.includes('p')) {
      setPendingPromotion({ from: selectedSq, to: sq })
      return
    }

    sendMove(selectedSq, sq)
  }, [selectedSq, isMyTurn, view, myColor, sendMove])

  const handlePromotion = (piece) => {
    if (!pendingPromotion) return
    sendMove(pendingPromotion.from, pendingPromotion.to, piece)
    setPendingPromotion(null)
  }

  if (!view && !gameResult) {
    return (
      <div className="page flex-center flex-col gap-lg" style={{ minHeight: 'calc(100dvh - 60px)' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '3rem' }}>♟️</div>
          <h2>Chess</h2>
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

  const whiteUser = users[view?.whiteId]
  const blackUser = users[view?.blackId]
  const isSpectator = view && view.yourColor === null

  return (
    <div style={{ minHeight: '100dvh', background: '#080c14', display: 'flex', flexDirection: 'column' }}>
      {gameResult && <GameOver result={gameResult} myId={me?.id} navigate={navigate} roomCode={code} />}
      {pendingPromotion && <PromotionPicker color={myColor} onPick={handlePromotion} />}

      {/* Draw offer banner */}
      {view?.drawOffer && view.drawOffer !== me?.id && (
        <div style={{ background: '#1a2235', borderBottom: '1px solid #2a3a55', padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <span className="text-sm">Your opponent offered a draw.</span>
          <button className="btn btn-success btn-sm" onClick={() => handleRespondDraw(true)}>Accept</button>
          <button className="btn btn-ghost btn-sm" onClick={() => handleRespondDraw(false)}>Decline</button>
        </div>
      )}

      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', borderBottom: '1px solid #1a2235', background: 'rgba(8,12,20,.95)', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span style={{ fontSize: '1.2rem' }}>♟️</span>
          <span style={{ fontWeight: 700, color: 'var(--gold)' }}>Chess</span>
          <span className="badge badge-muted text-xs">{code}</span>
          {myColor && (
            <span className="badge" style={{ background: myColor === 'w' ? '#fff2' : '#0004', color: myColor === 'w' ? '#fff' : '#94a3b8' }}>
              {myColor === 'w' ? '⬜ White' : '⬛ Black'}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          {isSpectator && <SpectatorBanner />}
          {!isSpectator && isMyTurn && view?.drawOffer !== me?.id && (
            <button className="btn btn-ghost btn-sm" onClick={handleOfferDraw}>Offer Draw</button>
          )}
          {!isSpectator && (
            <button className="btn btn-ghost btn-sm" onClick={handleResign}>Resign</button>
          )}
        </div>
      </div>

      {/* Opponent info */}
      <div style={{ padding: '0.5rem 1rem', borderBottom: '1px solid #1a2235', display: 'flex', justifyContent: 'space-between', flexShrink: 0 }}>
        {[
          { uid: flipped ? view?.whiteId : view?.blackId, label: flipped ? '⬜ White' : '⬛ Black' },
        ].map(({ uid, label }) => {
          const u = users[uid]
          const isActive = view?.turnPlayerId === uid
          return (
            <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="avatar avatar-sm" style={{ background: u?.avatar?.color }}>{u?.avatar?.emoji}</span>
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: isActive ? 'var(--gold)' : '#94a3b8' }}>
                  {u?.username || uid?.slice(-4)} {label}
                </div>
                {isActive && <div style={{ fontSize: '0.65rem', color: 'var(--green)' }}>● thinking…</div>}
              </div>
            </div>
          )
        })}
      </div>

      {/* Board */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0.5rem 0.75rem' }}>
        {view?.fen && (
          <ChessBoard
            fen={view.fen}
            legalMoves={view.legalMoves || []}
            selectedSq={selectedSq}
            onSquareClick={handleSquareClick}
            flipped={flipped}
            lastMove={lastMove}
            inCheck={view.isInCheck}
            turnColor={view.turn}
          />
        )}
        {/* Clock */}
        {view?.timeLeft && (
          <ChessClock
            timeLeft={view.timeLeft}
            turn={view.turn}
            active={view.status === 'active'}
          />
        )}
      </div>

      {/* My info + move history */}
      <div style={{ padding: '0.5rem 1rem', borderTop: '1px solid #1a2235', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
        {[
          { uid: flipped ? view?.blackId : view?.whiteId, label: flipped ? '⬛ Black' : '⬜ White' },
        ].map(({ uid, label }) => {
          const u = users[uid]
          const isActive = view?.turnPlayerId === uid
          return (
            <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="avatar avatar-sm" style={{ background: u?.avatar?.color }}>{u?.avatar?.emoji}</span>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: isActive ? 'var(--gold)' : '#94a3b8' }}>
                {u?.username || uid?.slice(-4)} {label}
                {isActive && <span style={{ color: 'var(--gold)', marginLeft: '0.4rem' }}>← your turn</span>}
              </div>
            </div>
          )
        })}
      </div>

      {/* Move history strip */}
      <div style={{ padding: '0.5rem 1rem', borderTop: '1px solid #1a2235', background: '#0b0f1a', overflowX: 'auto', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: '0.35rem', minWidth: 'max-content', alignItems: 'center' }}>
          {(view?.moveHistory || []).slice(-20).map((san, i) => (
            <span key={i} style={{
              fontSize: '0.72rem',
              padding: '0.15rem 0.4rem',
              borderRadius: 4,
              background: '#1a2235',
              color: '#94a3b8',
              fontFamily: 'monospace',
            }}>{san}</span>
          ))}
          {!view?.moveHistory?.length && (
            <span style={{ fontSize: '0.72rem', color: '#475569' }}>No moves yet</span>
          )}
        </div>
      </div>

      {/* Status bar */}
      <div style={{ padding: '0.5rem 1rem', borderTop: '1px solid #1a2235', background: 'rgba(8,12,20,.98)', flexShrink: 0 }}>
        {isMyTurn ? (
          <span style={{ fontSize: '0.8rem', color: 'var(--gold)' }}>⭐ Your turn — {selectedSq ? `${selectedSq} selected` : 'click a piece'}</span>
        ) : isSpectator ? (
          <span style={{ fontSize: '0.8rem', color: '#3b82f6' }}>👁️ Spectating</span>
        ) : (
          <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Waiting for opponent…</span>
        )}
        {view?.isInCheck && isMyTurn && (
          <span style={{ marginLeft: '0.75rem', color: 'var(--red)', fontWeight: 700 }}>⚠️ You are in check!</span>
        )}
      </div>

      {/* Floating chat */}
      <InGameChat roomCode={code} users={users} />
    </div>
  )
}
