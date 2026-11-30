import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import useAuthStore from '../store/authStore'

const TABS = [
  { key: 'overall', label: '🏆 Overall', emoji: '🏆' },
  { key: 'matatu', label: '🃏 Matatu', emoji: '🃏' },
  { key: 'ludo', label: '🎲 Ludo', emoji: '🎲' },
  { key: 'chess', label: '♟️ Chess', emoji: '♟️' },
]

const medals = ['🥇', '🥈', '🥉']

export default function Leaderboard() {
  const [tab, setTab] = useState('overall')
  const me = useAuthStore((s) => s.user)

  const { data, isLoading } = useQuery({
    queryKey: ['leaderboard', tab],
    queryFn: () => api.get(`/leaderboard${tab !== 'overall' ? `?game=${tab}` : ''}`),
  })

  const entries = data?.leaderboard || []

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 700 }}>
        <h2 style={{ marginBottom: '1rem' }}>🏆 Leaderboard</h2>

        {/* Podium */}
        {entries.length >= 3 && tab === 'overall' && (
          <div className="grid-3" style={{ marginBottom: '1.5rem', alignItems: 'end' }}>
            {[entries[1], entries[0], entries[2]].map((e, i) => {
              const heights = ['100px', '130px', '80px']
              const pos = i === 1 ? 0 : i === 0 ? 1 : 2
              return (
                <div key={e.player.id} style={{ textAlign: 'center' }}>
                  <div
                    className="card"
                    style={{
                      height: heights[i],
                      display: 'flex', flexDirection: 'column',
                      alignItems: 'center', justifyContent: 'flex-end',
                      paddingBottom: '0.75rem',
                      border: `2px solid ${pos === 0 ? '#fbbf24' : pos === 1 ? '#94a3b8' : '#d97706'}`,
                    }}
                  >
                    <span className="avatar avatar-lg" style={{ background: e.player.avatar?.color }}>
                      {e.player.avatar?.emoji}
                    </span>
                    <div className="font-semibold text-sm" style={{ marginTop: '0.35rem' }}>
                      {medals[pos]}
                    </div>
                    <div className="text-xs text-secondary">{e.player.username}</div>
                    <div className="text-gold font-bold text-sm">{e.rating} ELO</div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="tabs" style={{ marginBottom: '1rem' }}>
          {TABS.map((t) => (
            <button key={t.key} className={`tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex-center" style={{ padding: '3rem' }}>
            <span className="spinner" />
          </div>
        ) : entries.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🏆</div>
            No ranked players yet — play a match to appear here!
          </div>
        ) : (
          <div className="flex-col gap-xs">
            {entries.map((e) => (
              <div
                key={e.player.id}
                className="card flex-between"
                style={{
                  padding: '0.75rem 1rem',
                  ...(e.player.id === me?.id ? { border: '1.5px solid var(--gold)', background: 'rgba(245,158,11,.06)' } : {}),
                }}
              >
                <div className="flex-center gap-sm">
                  <span style={{ width: 28, textAlign: 'center', fontWeight: 700 }} className={e.rank <= 3 ? `rank-${e.rank}` : 'text-muted'}>
                    {e.rank <= 3 ? medals[e.rank - 1] : e.rank}
                  </span>
                  <span className="avatar avatar-sm" style={{ background: e.player.avatar?.color }}>
                    {e.player.avatar?.emoji}
                  </span>
                  <span className={`font-semibold ${e.player.id === me?.id ? 'text-gold' : ''}`}>
                    {e.player.username}
                  </span>
                </div>
                <div className="flex-center gap-md">
                  <span className="text-sm">
                    <span className="text-green font-semibold">{e.gameWins}W</span>
                    <span className="text-muted"> / {e.totalLosses}L</span>
                  </span>
                  <span className="badge badge-gold">{e.rating} ELO</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
