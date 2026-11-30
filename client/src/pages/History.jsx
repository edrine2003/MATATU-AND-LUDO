/**
 * Match History page — shows the user's past games with result badges,
 * links to chess replay, and per-game filtering.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import useAuthStore from '../store/authStore'

const GAME_EMOJI = { matatu: '🃏', ludo: '🎲', chess: '♟️' }
const FILTERS = [
  { key: '', label: 'All Games' },
  { key: 'matatu', label: '🃏 Matatu' },
  { key: 'ludo',   label: '🎲 Ludo' },
  { key: 'chess',  label: '♟️ Chess' },
]

function duration(start, end) {
  if (!start || !end) return '—'
  const ms = new Date(end) - new Date(start)
  const m  = Math.floor(ms / 60000)
  const s  = Math.floor((ms % 60000) / 1000)
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr)
  const m = Math.floor(diff / 60000)
  if (m < 1)   return 'just now'
  if (m < 60)  return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24)  return `${h}h ago`
  const d = Math.floor(h / 24)
  return `${d}d ago`
}

export default function History() {
  const me = useAuthStore(s => s.user)
  const [gameFilter, setGameFilter] = useState('')
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['history', gameFilter, page],
    queryFn: () => api.get(`/history/me?page=${page}&limit=20${gameFilter ? `&game=${gameFilter}` : ''}`),
    keepPreviousData: true,
  })

  const matches = data?.matches || []
  const totalPages = data?.pages || 1

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 760 }}>
        <h2 style={{ marginBottom: '1rem' }}>📋 Match History</h2>

        {/* Filters */}
        <div className="tabs" style={{ marginBottom: '1.25rem' }}>
          {FILTERS.map(f => (
            <button
              key={f.key}
              className={`tab ${gameFilter === f.key ? 'active' : ''}`}
              onClick={() => { setGameFilter(f.key); setPage(1) }}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex-center" style={{ padding: '3rem' }}>
            <span className="spinner" />
          </div>
        ) : matches.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📋</div>
            No matches yet. Play a game to see your history here!
          </div>
        ) : (
          <div className="flex-col gap-sm" style={{ marginBottom: '1rem' }}>
            {matches.map(m => {
              const isWin  = m.result === 'win'
              const isLoss = m.result === 'loss'
              const opponent = m.players.find(p => p.id !== me?.id)
              return (
                <div
                  key={m.id}
                  className="card"
                  style={{
                    borderLeft: `4px solid ${isWin ? 'var(--green)' : isLoss ? 'var(--red)' : 'var(--border)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    flexWrap: 'wrap',
                  }}
                >
                  {/* Game type */}
                  <span style={{ fontSize: '1.6rem', flexShrink: 0 }}>
                    {GAME_EMOJI[m.gameType]}
                  </span>

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span className="font-semibold" style={{ textTransform: 'capitalize' }}>
                        {m.gameType}
                      </span>
                      <span
                        className={`badge ${isWin ? 'badge-green' : isLoss ? 'badge-red' : 'badge-muted'}`}
                      >
                        {isWin ? '🏆 Win' : isLoss ? '💀 Loss' : '—'}
                      </span>
                      {m.status === 'in_progress' && (
                        <span className="badge badge-blue">Live</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem', flexWrap: 'wrap' }}>
                      {m.players.map(p => (
                        <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                          <span
                            className="avatar avatar-sm"
                            style={{ background: p.avatar?.color, width: 20, height: 20, fontSize: '0.65rem' }}
                          >
                            {p.avatar?.emoji}
                          </span>
                          <span
                            className="text-xs"
                            style={{ color: p.id === me?.id ? 'var(--gold)' : 'var(--text-secondary)', fontWeight: p.isWinner ? 700 : 400 }}
                          >
                            {p.username}{p.isWinner ? ' 🏆' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Meta */}
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="text-xs text-muted">{timeAgo(m.startedAt)}</div>
                    <div className="text-xs text-muted">
                      {duration(m.startedAt, m.finishedAt)}
                    </div>
                    {/* Chess replay link */}
                    {m.gameType === 'chess' && m.status === 'finished' && (
                      <Link
                        to={`/history/${m.id}/replay`}
                        className="btn btn-ghost btn-sm"
                        style={{ marginTop: '0.3rem', fontSize: '0.7rem', padding: '0.2rem 0.6rem' }}
                      >
                        ▶ Replay
                      </Link>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex-center gap-sm">
            <button
              className="btn btn-ghost btn-sm"
              disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}
            >
              ← Prev
            </button>
            <span className="text-sm text-secondary">
              Page {page} of {totalPages}
            </span>
            <button
              className="btn btn-ghost btn-sm"
              disabled={page >= totalPages}
              onClick={() => setPage(p => p + 1)}
            >
              Next →
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
