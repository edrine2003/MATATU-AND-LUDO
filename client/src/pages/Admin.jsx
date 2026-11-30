/**
 * Admin.jsx — platform management dashboard.
 * Live stats, user list, active sessions, activity feed, match management.
 */
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import api from '../lib/api'
import { toast } from '../store/uiStore'

function StatCard({ icon, label, value, sub, color }) {
  return (
    <div className="card" style={{ textAlign: 'center' }}>
      <div style={{ fontSize: '1.6rem', marginBottom: '0.25rem' }}>{icon}</div>
      <div style={{ fontSize: '1.8rem', fontWeight: 800, color: color || 'var(--gold)' }}>{value ?? '…'}</div>
      <div className="text-sm font-semibold">{label}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  )
}

function StatsTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: () => api.get('/admin/stats'),
    refetchInterval: 15000,
  })
  const s = data

  return (
    <div>
      <div className="grid-3" style={{ marginBottom: '1.5rem' }}>
        <StatCard icon="👥" label="Total Players" value={s?.users.total} sub={`+${s?.users.last24h ?? 0} today`} />
        <StatCard icon="🎮" label="Total Matches" value={s?.matches.total} sub={`${s?.matches.active ?? 0} live now`} color="var(--green)" />
        <StatCard icon="🏆" label="Tournaments" value={s?.tournaments.total} sub={`${s?.tournaments.active ?? 0} active`} color="var(--purple)" />
      </div>

      <div className="grid-2" style={{ marginBottom: '1.5rem' }}>
        <div className="card">
          <h3 style={{ marginBottom: '0.75rem' }}>Matches Today</h3>
          <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--gold)' }}>
            {s?.matches.last24h ?? '…'}
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: '0.75rem' }}>By Game</h3>
          {(s?.gameBreakdown || []).map(g => (
            <div key={g.game} className="flex-between" style={{ marginBottom: '0.4rem' }}>
              <span className="text-sm capitalize">{g.game}</span>
              <span className="badge badge-gold">{g.count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function UsersTab() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const debouncedQ = q

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'users', debouncedQ, page],
    queryFn: () => api.get(`/admin/users?q=${encodeURIComponent(debouncedQ)}&page=${page}`),
    keepPreviousData: true,
  })

  const users = data?.users || []

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap' }}>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="Search username or email…"
          value={q}
          onChange={e => { setQ(e.target.value); setPage(1) }}
        />
        <span className="text-sm text-muted">{data?.total ?? 0} players</span>
      </div>

      {isLoading ? (
        <div className="flex-center" style={{ padding: '2rem' }}><span className="spinner" /></div>
      ) : (
        <div className="flex-col gap-xs">
          {users.map(u => (
            <div key={u.id} className="card flex-between" style={{ padding: '0.75rem 1rem' }}>
              <div className="flex-center gap-sm">
                <span className="avatar avatar-sm" style={{ background: u.avatar?.color }}>
                  {u.avatar?.emoji}
                </span>
                <div>
                  <div className="font-semibold text-sm">{u.username}</div>
                  <div className="text-xs text-muted">{u.email}</div>
                </div>
              </div>
              <div className="flex-center gap-sm">
                <div style={{ textAlign: 'right' }}>
                  <div className="text-xs"><span className="text-gold font-semibold">{u.rating}</span> ELO</div>
                  <div className="text-xs text-muted">{u.totalMatches} matches</div>
                </div>
                <div className="text-xs text-muted">
                  {new Date(u.createdAt).toLocaleDateString('en-UG', { dateStyle: 'short' })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {(data?.pages || 1) > 1 && (
        <div className="flex-center gap-sm" style={{ marginTop: '1rem' }}>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
          <span className="text-sm text-secondary">Page {page} of {data.pages}</span>
          <button className="btn btn-ghost btn-sm" disabled={page >= data.pages} onClick={() => setPage(p => p + 1)}>Next →</button>
        </div>
      )}
    </div>
  )
}

function MatchesTab() {
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'matches', statusFilter, page],
    queryFn: () => api.get(`/admin/matches?page=${page}${statusFilter ? `&status=${statusFilter}` : ''}`),
    refetchInterval: 10000,
    keepPreviousData: true,
  })

  const abandon = useMutation({
    mutationFn: (matchId) => api.post(`/admin/matches/${matchId}/abandon`),
    onSuccess: () => { qc.invalidateQueries(['admin', 'matches']); toast.success('Match abandoned') },
    onError: (e) => toast.error(e.message),
  })

  const matches = data?.matches || []

  return (
    <div>
      <div className="tabs" style={{ marginBottom: '1rem' }}>
        {[{ k: '', l: 'All' }, { k: 'in_progress', l: '🟢 Live' }, { k: 'finished', l: 'Finished' }, { k: 'abandoned', l: 'Abandoned' }].map(f => (
          <button key={f.k} className={`tab ${statusFilter === f.k ? 'active' : ''}`} onClick={() => { setStatusFilter(f.k); setPage(1) }}>
            {f.l}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex-center" style={{ padding: '2rem' }}><span className="spinner" /></div>
      ) : matches.length === 0 ? (
        <div className="empty-state"><div className="empty-icon">🎮</div>No matches.</div>
      ) : (
        <div className="flex-col gap-xs">
          {matches.map(m => (
            <div key={m.id} className="card flex-between" style={{ padding: '0.75rem 1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div className="flex-center gap-sm">
                  <span className="text-sm font-semibold capitalize">{m.gameType}</span>
                  <span className={`badge ${m.status === 'in_progress' ? 'badge-green' : m.status === 'finished' ? 'badge-muted' : 'badge-red'}`}>
                    {m.status}
                  </span>
                  {m.roomCode && <span className="badge badge-muted text-xs">{m.roomCode}</span>}
                </div>
                <div className="text-xs text-muted" style={{ marginTop: '0.25rem' }}>
                  {m.players.map(p => `${p.username}${p.isWinner ? ' 🏆' : ''}`).join(' vs ')}
                </div>
                <div className="text-xs text-muted">
                  {new Date(m.startedAt).toLocaleString('en-UG', { dateStyle: 'short', timeStyle: 'short' })}
                </div>
              </div>
              {m.status === 'in_progress' && (
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => { if (window.confirm('Force-abandon this match?')) abandon.mutate(m.id) }}
                >
                  Abandon
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {(data?.pages || 1) > 1 && (
        <div className="flex-center gap-sm" style={{ marginTop: '1rem' }}>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
          <span className="text-sm text-secondary">Page {page} of {data.pages}</span>
          <button className="btn btn-ghost btn-sm" disabled={page >= data.pages} onClick={() => setPage(p => p + 1)}>Next →</button>
        </div>
      )}
    </div>
  )
}

function SessionsTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: () => api.get('/admin/sessions'),
    refetchInterval: 5000,
  })

  return (
    <div>
      <div className="flex-center gap-md" style={{ marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <div className="stat-block">
          <div className="stat-value">{data?.sessions?.length ?? 0}</div>
          <div className="stat-label">Active Game Sessions</div>
        </div>
        <div className="stat-block">
          <div className="stat-value">{data?.onlinePlayers ?? 0}</div>
          <div className="stat-label">Connected Sockets</div>
        </div>
      </div>

      {isLoading ? (
        <div className="flex-center" style={{ padding: '2rem' }}><span className="spinner" /></div>
      ) : !data?.sessions?.length ? (
        <div className="empty-state"><div className="empty-icon">🎮</div>No active game sessions.</div>
      ) : (
        <div className="flex-col gap-xs">
          {data.sessions.map(s => (
            <div key={s.roomId} className="card flex-between" style={{ padding: '0.75rem 1rem' }}>
              <div>
                <span className="font-semibold capitalize">{s.game}</span>
                <span className="badge badge-green" style={{ marginLeft: '0.5rem' }}>Live</span>
                <div className="text-xs text-muted">{s.roomCode} · {s.players} players</div>
              </div>
              <Link to={`/room/${s.roomCode}`} className="btn btn-ghost btn-sm">View Room</Link>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ActivityTab() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'activity'],
    queryFn: () => api.get('/admin/activity'),
    refetchInterval: 10000,
  })

  const events = data?.events || []

  function timeAgo(ts) {
    const diff = Date.now() - new Date(ts)
    const m = Math.floor(diff / 60000)
    if (m < 1) return 'just now'
    if (m < 60) return `${m}m ago`
    return `${Math.floor(m / 60)}h ago`
  }

  return (
    <div>
      {isLoading ? (
        <div className="flex-center" style={{ padding: '2rem' }}><span className="spinner" /></div>
      ) : events.length === 0 ? (
        <div className="empty-state"><div className="empty-icon">📊</div>No recent activity.</div>
      ) : (
        <div className="flex-col gap-xs">
          {events.map((e, i) => (
            <div key={i} className="card flex-between" style={{ padding: '0.65rem 1rem', fontSize: '0.82rem' }}>
              <div className="flex-center gap-sm">
                <span>
                  {e.type === 'register' ? '🆕' : e.status === 'finished' ? '✅' : '🎮'}
                </span>
                <span>
                  {e.type === 'register'
                    ? <><span className="font-semibold">{e.username}</span> joined the platform</>
                    : <><span className="text-muted capitalize">{e.game}</span> match — {e.players?.join(' vs ')}</>
                  }
                </span>
              </div>
              <span className="text-xs text-muted">{timeAgo(e.ts)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const TABS = [
  { key: 'stats',    label: '📊 Stats' },
  { key: 'users',    label: '👥 Users' },
  { key: 'matches',  label: '🎮 Matches' },
  { key: 'sessions', label: '⚡ Live' },
  { key: 'activity', label: '📋 Activity' },
]

export default function Admin() {
  const [tab, setTab] = useState('stats')

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 900 }}>
        <div className="flex-between" style={{ marginBottom: '1.25rem' }}>
          <h2>⚙️ Admin Panel</h2>
          <span className="badge badge-red">Admin Only</span>
        </div>

        <div className="tabs" style={{ marginBottom: '1.5rem' }}>
          {TABS.map(t => (
            <button key={t.key} className={`tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'stats'    && <StatsTab />}
        {tab === 'users'    && <UsersTab />}
        {tab === 'matches'  && <MatchesTab />}
        {tab === 'sessions' && <SessionsTab />}
        {tab === 'activity' && <ActivityTab />}
      </div>
    </div>
  )
}
