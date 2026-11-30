/**
 * ChessReplay.jsx — step through a completed chess game move by move.
 * Loads the full game state from the history API and renders the board
 * at each position in the move list.
 */
import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Chess } from 'chess.js'
import api from '../lib/api'
import useAuthStore from '../store/authStore'

// ── Board (reuse same layout as ChessGame) ────────────────────────────────────
const PIECE_UNICODE = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
}
const FILES = ['a','b','c','d','e','f','g','h']
const RANKS = [8,7,6,5,4,3,2,1]

function ReplayBoard({ fen, lastMoveSAN, moveIndex }) {
  const chess = new Chess(fen)

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(8, 1fr)',
      border: '2px solid #2a3a55',
      borderRadius: 4,
      overflow: 'hidden',
      width: '100%',
      maxWidth: 400,
      aspectRatio: '1',
      userSelect: 'none',
    }}>
      {RANKS.map(rank => FILES.map(file => {
        const sq     = `${file}${rank}`
        const piece  = chess.get(sq)
        const isDark = (FILES.indexOf(file) + rank) % 2 === 0
        const bg     = isDark ? '#b58863' : '#f0d9b5'

        return (
          <div
            key={sq}
            style={{
              background: bg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              aspectRatio: '1',
              position: 'relative',
            }}
          >
            {piece && (
              <span style={{
                fontSize: 'clamp(1rem, 3.5vw, 1.8rem)',
                lineHeight: 1,
                color: piece.color === 'w' ? '#fff' : '#1a1a1a',
                textShadow: piece.color === 'w'
                  ? '0 0 2px #000, 0 0 2px #000'
                  : '0 0 2px #fff, 0 0 1px #aaa',
              }}>
                {PIECE_UNICODE[piece.color + piece.type.toUpperCase()]}
              </span>
            )}
            {file === 'a' && (
              <span style={{ position: 'absolute', top: 2, left: 3, fontSize: '0.5rem', color: isDark ? '#f0d9b5' : '#b58863', fontWeight: 700 }}>
                {rank}
              </span>
            )}
            {rank === 1 && (
              <span style={{ position: 'absolute', bottom: 2, right: 3, fontSize: '0.5rem', color: isDark ? '#f0d9b5' : '#b58863', fontWeight: 700 }}>
                {file}
              </span>
            )}
          </div>
        )
      }))}
    </div>
  )
}

// ── Replay controller ─────────────────────────────────────────────────────────
function buildPositions(moves) {
  // Start from initial position, replay each move
  const chess = new Chess()
  const positions = [{ fen: chess.fen(), san: null, moveNumber: 0 }]
  for (const san of moves) {
    try {
      chess.move(san)
      positions.push({ fen: chess.fen(), san, moveNumber: positions.length })
    } catch {
      break // Stop at any illegal move in history
    }
  }
  return positions
}

export default function ChessReplay() {
  const { matchId } = useParams()
  const me = useAuthStore(s => s.user)
  const [step, setStep] = useState(0)
  const [autoPlay, setAutoPlay] = useState(false)

  const { data, isLoading, isError } = useQuery({
    queryKey: ['match', matchId],
    queryFn: () => api.get(`/history/${matchId}`),
  })

  const match      = data?.match
  const gameState  = data?.gameState
  const moves      = gameState?.moves?.map(m => m.san) || []
  const positions  = moves.length ? buildPositions(moves) : []
  const current    = positions[step] || null
  const isStart    = step === 0
  const isEnd      = step === positions.length - 1

  // Auto-play
  useEffect(() => {
    if (!autoPlay || isEnd) { setAutoPlay(false); return }
    const t = setTimeout(() => setStep(s => s + 1), 900)
    return () => clearTimeout(t)
  }, [autoPlay, step, isEnd])

  // Keyboard navigation
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'ArrowLeft')  setStep(s => Math.max(0, s - 1))
      if (e.key === 'ArrowRight') setStep(s => Math.min(positions.length - 1, s + 1))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [positions.length])

  if (isLoading) {
    return (
      <div className="flex-center" style={{ minHeight: '60vh' }}>
        <span className="spinner" style={{ width: 36, height: 36 }} />
      </div>
    )
  }

  if (isError || !match) {
    return (
      <div className="flex-center flex-col gap-md" style={{ minHeight: '60vh' }}>
        <h3>Match not found</h3>
        <Link to="/history" className="btn btn-primary">Back to History</Link>
      </div>
    )
  }

  if (match.gameType !== 'chess') {
    return (
      <div className="flex-center flex-col gap-md" style={{ minHeight: '60vh' }}>
        <h3>Replay is only available for Chess matches.</h3>
        <Link to="/history" className="btn btn-primary">Back</Link>
      </div>
    )
  }

  const whitePlayer = match.players.find(p => p.id === gameState?.whiteId) || match.players[0]
  const blackPlayer = match.players.find(p => p.id === gameState?.blackId) || match.players[1]

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 640 }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <Link to="/history" className="btn btn-ghost btn-sm">←</Link>
          <div>
            <h2 style={{ marginBottom: '0.1rem' }}>♟️ Chess Replay</h2>
            <p className="text-xs text-muted">
              {new Date(match.startedAt).toLocaleDateString('en-UG', { dateStyle: 'medium' })}
              {' · '}{moves.length} moves
            </p>
          </div>
        </div>

        {/* Players */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          {[
            { p: blackPlayer, label: '⬛ Black', top: true },
          ].map(({ p, label, top }) => p && (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="avatar avatar-sm" style={{ background: p.avatar?.color }}>
                {p.avatar?.emoji}
              </span>
              <span className="text-sm font-semibold" style={{ color: p.isWinner ? 'var(--gold)' : 'var(--text-secondary)' }}>
                {p.username} {label} {p.isWinner ? '🏆' : ''}
              </span>
            </div>
          ))}
        </div>

        {/* Board */}
        <div className="flex-center" style={{ marginBottom: '0.75rem' }}>
          {current ? (
            <ReplayBoard fen={current.fen} san={current.san} moveIndex={step} />
          ) : (
            <div style={{ width: 400, height: 400, background: '#1a2235', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="text-muted text-sm">No move data available</span>
            </div>
          )}
        </div>

        {/* White player */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
          {[
            { p: whitePlayer, label: '⬜ White' },
          ].map(({ p, label }) => p && (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="avatar avatar-sm" style={{ background: p.avatar?.color }}>
                {p.avatar?.emoji}
              </span>
              <span className="text-sm font-semibold" style={{ color: p.isWinner ? 'var(--gold)' : 'var(--text-secondary)' }}>
                {p.username} {label} {p.isWinner ? '🏆' : ''}
              </span>
            </div>
          ))}
          <div className="text-sm text-secondary">
            {current?.san
              ? `Move ${step}: ${current.san}`
              : 'Starting position'}
          </div>
        </div>

        {/* Controls */}
        <div
          className="card"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}
        >
          <button className="btn btn-ghost btn-sm" onClick={() => { setAutoPlay(false); setStep(0) }} disabled={isStart}>⏮</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setAutoPlay(false); setStep(s => Math.max(0, s - 1)) }} disabled={isStart}>◀</button>
          <button
            className={`btn btn-sm ${autoPlay ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => setAutoPlay(p => !p)}
            disabled={positions.length === 0}
          >
            {autoPlay ? '⏸ Pause' : '▶ Play'}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setAutoPlay(false); setStep(s => Math.min(positions.length - 1, s + 1)) }} disabled={isEnd}>▶</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setAutoPlay(false); setStep(positions.length - 1) }} disabled={isEnd}>⏭</button>
          <span className="text-xs text-muted" style={{ minWidth: 60, textAlign: 'center' }}>
            {step} / {positions.length - 1}
          </span>
        </div>

        {/* Move list */}
        <div style={{ marginTop: '1rem' }}>
          <h3 style={{ marginBottom: '0.5rem' }}>Moves</h3>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))',
            gap: '0.25rem',
            maxHeight: 200,
            overflowY: 'auto',
          }}>
            {positions.slice(1).map((pos, i) => {
              const moveNum = i + 1
              const isCurrentStep = step === moveNum
              const side = i % 2 === 0 ? '⬜' : '⬛'
              return (
                <button
                  key={i}
                  onClick={() => { setAutoPlay(false); setStep(moveNum) }}
                  style={{
                    padding: '0.25rem 0.5rem',
                    borderRadius: 6,
                    border: `1.5px solid ${isCurrentStep ? 'var(--gold)' : '#2a3a55'}`,
                    background: isCurrentStep ? 'rgba(245,158,11,.12)' : '#111827',
                    color: isCurrentStep ? 'var(--gold)' : '#94a3b8',
                    fontSize: '0.75rem',
                    fontFamily: 'monospace',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {side} {pos.san}
                </button>
              )
            })}
          </div>
          <p className="text-xs text-muted" style={{ marginTop: '0.5rem' }}>
            Use ← → arrow keys to navigate
          </p>
        </div>
      </div>
    </div>
  )
}
