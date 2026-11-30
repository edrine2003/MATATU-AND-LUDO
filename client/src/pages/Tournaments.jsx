import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import api from '../lib/api'
import useAuthStore from '../store/authStore'
import { toast } from '../store/uiStore'
import { getSocket } from '../lib/socket'
import { useEffect } from 'react'

const GAME_EMOJI = { matatu: '🃏', ludo: '🎲', chess: '♟️' }
const STATUS_BADGE = {
  registration: 'badge-blue',
  active: 'badge-green',
  finished: 'badge-muted',
}

function CreateModal({ onClose }) {
  const qc = useQueryClient()
  const [form, setForm] = useState({ name: '', gameType: 'matatu', maxPlayers: 8 })
  const [err, setErr] = useState('')

  const mutation = useMutation({
    mutationFn: (data) => api.post('/tournaments', data),
    onSuccess: () => { qc.invalidateQueries(['tournaments']); toast.success('Tournament created!'); onClose() },
    onError: (e) => setErr(e.message),
  })

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>✕</button>
        <h3 style={{ marginBottom: '1.25rem' }}>Create Tournament</h3>
        {err && <p className="form-error" style={{ marginBottom: '0.75rem' }}>{err}</p>}

        <div className="input-group" style={{ marginBottom: '1rem' }}>
          <label className="input-label">Name</label>
          <input className="input" placeholder="Weekend Matatu Cup" value={form.name}
            onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
        </div>

        <div className="input-group" style={{ marginBottom: '1rem' }}>
          <span className="input-label">Game</span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {['matatu','ludo','chess'].map(g => (
              <button key={g} onClick={() => setForm(p => ({ ...p, gameType: g }))}
                className={`btn btn-sm ${form.gameType === g ? 'btn-primary' : 'btn-ghost'}`}>
                {GAME_EMOJI[g]} {g}
              </button>
            ))}
          </div>
        </div>

        <div className="input-group" style={{ marginBottom: '1.5rem' }}>
          <span className="input-label">Max Players</span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {[4, 8].map(n => (
              <button key={n} onClick={() => setForm(p => ({ ...p, maxPlayers: n }))}
                className={`btn btn-sm ${form.maxPlayers === n ? 'btn-primary' : 'btn-ghost'}`}>
                {n} players
              </button>
            ))}
          </div>
        </div>

        <button className="btn btn-primary btn-block" onClick={() => mutation.mutate(form)} disabled={mutation.isPending}>
          {mutation.isPending ? <span className="spinner spinner-sm" /> : 'Create Tournament'}
        </button>
      </div>
    </div>
  )
}

function BracketView({ bracket, users, myId }) {
  if (!bracket?.rounds?.length) return <p className="text-muted text-sm">Bracket not yet generated.</p>

  return (
    <div style={{ overflowX: 'auto', paddingBottom: '0.5rem' }}>
      <div style={{ display: 'flex', gap: '2rem', minWidth: 'max-content', alignItems: 'flex-start' }}>
        {bracket.rounds.map((round, ri) => (
          <div key={ri} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: 180 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              {ri === bracket.rounds.length - 1 ? '🏆 Final' : `Round ${ri + 1}`}
            </div>
            {round.matches.map(m => (
              <div key={m.id} style={{
                background: '#1a2235',
                border: '1px solid #2a3a55',
                borderRadius: 8,
                padding: '0.6rem 0.75rem',
              }}>
                {[m.player1, m.player2].map((pid, i) => {
                  const u = users?.[pid]
                  const isWinner = m.winner === pid
                  const isBye = pid === null
                  const isMe = pid === myId
                  return (
                    <div key={i} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '0.2rem 0',
                      borderBottom: i === 0 ? '1px solid #2a3a55' : 'none',
                      opacity: isBye ? 0.4 : 1,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        {u && <span className="avatar avatar-sm" style={{ background: u.avatar?.color, width: 20, height: 20, fontSize: '0.65rem' }}>{u.avatar?.emoji}</span>}
                        <span style={{ fontSize: '0.78rem', fontWeight: isMe ? 700 : 400, color: isWinner ? 'var(--gold)' : isMe ? '#e2e8f0' : '#94a3b8' }}>
                          {isBye ? 'BYE' : (u?.username || pid?.slice(-6) || '?')}
                        </span>
                      </div>
                      {isWinner && <span style={{ fontSize: '0.8rem' }}>🏆</span>}
                    </div>
                  )
                })}
                {m.roomCode && m.status === 'active' && (
                  <Link to={`/room/${m.roomCode}`} className="btn btn-primary btn-sm" style={{ marginTop: '0.4rem', fontSize: '0.7rem' }}>
                    Enter Room
                  </Link>
                )}
              </div>
            ))}
          </div>
        ))}
        {bracket.champion && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: 140 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#f59e0b' }}>🎉 CHAMPION</div>
            <div style={{ background: 'rgba(245,158,11,.12)', border: '1.5px solid var(--gold)', borderRadius: 8, padding: '0.75rem', textAlign: 'center' }}>
              <div style={{ fontSize: '1.4rem' }}>🏆</div>
              <div style={{ fontWeight: 700, color: 'var(--gold)', fontSize: '0.85rem' }}>
                {users?.[bracket.champion]?.username || bracket.champion?.slice(-6)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function TournamentCard({ t, myId, onJoin, onLeave, onStart }) {
  const isParticipant = t.participants.some(p => p.id === myId)
  const isHost = t.createdById === myId
  const isFull = t.participants.length >= t.maxPlayers

  // Build users map for bracket
  const users = {}
  t.participants.forEach(p => { users[p.id] = p })

  const [showBracket, setShowBracket] = useState(false)

  return (
    <div className="card" style={{ marginBottom: '1rem' }}>
      <div className="flex-between" style={{ marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '1.4rem' }}>{GAME_EMOJI[t.gameType]}</span>
          <div>
            <div className="font-semibold">{t.name}</div>
            <div className="text-xs text-muted">{t.participants.length}/{t.maxPlayers} players</div>
          </div>
        </div>
        <span className={`badge ${STATUS_BADGE[t.status] || 'badge-muted'}`}>{t.status}</span>
      </div>

      {/* Participants */}
      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
        {t.participants.map(p => (
          <span key={p.id} className="avatar avatar-sm" title={p.username} style={{ background: p.avatar?.color }}>
            {p.avatar?.emoji}
          </span>
        ))}
        {Array.from({ length: t.maxPlayers - t.participants.length }).map((_, i) => (
          <span key={i} style={{ width: 30, height: 30, borderRadius: '50%', border: '1.5px dashed #2a3a55', display: 'inline-flex' }} />
        ))}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {t.status === 'registration' && !isParticipant && !isFull && (
          <button className="btn btn-primary btn-sm" onClick={() => onJoin(t.id)}>Join</button>
        )}
        {t.status === 'registration' && isParticipant && !isHost && (
          <button className="btn btn-ghost btn-sm" onClick={() => onLeave(t.id)}>Leave</button>
        )}
        {t.status === 'registration' && isHost && t.participants.length >= 2 && (
          <button className="btn btn-success btn-sm" onClick={() => onStart(t.id)}>▶ Start</button>
        )}
        {(t.status === 'active' || t.bracket?.rounds?.length) && (
          <button className="btn btn-ghost btn-sm" onClick={() => setShowBracket(x => !x)}>
            {showBracket ? 'Hide Bracket' : 'View Bracket'}
          </button>
        )}
      </div>

      {showBracket && (
        <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid #2a3a55' }}>
          <BracketView bracket={t.bracket} users={users} myId={myId} />
        </div>
      )}
    </div>
  )
}

export default function Tournaments() {
  const [showCreate, setShowCreate] = useState(false)
  const [tab, setTab] = useState('registration')
  const me = useAuthStore(s => s.user)
  const qc = useQueryClient()
  const navigate = useNavigate()

  const { data, isLoading } = useQuery({
    queryKey: ['tournaments', tab],
    queryFn: () => api.get(`/tournaments?status=${tab}`),
    refetchInterval: 15000,
  })

  const tournaments = data?.tournaments || []

  // Listen for real-time tournament updates
  useEffect(() => {
    const socket = getSocket()
    if (!socket) return
    const refresh = () => qc.invalidateQueries(['tournaments'])
    socket.on('tournament:started', refresh)
    socket.on('tournament:update', refresh)
    return () => { socket.off('tournament:started', refresh); socket.off('tournament:update', refresh) }
  }, [qc])

  const joinMut = useMutation({
    mutationFn: (id) => api.post(`/tournaments/${id}/join`),
    onSuccess: () => { qc.invalidateQueries(['tournaments']); toast.success('Joined tournament!') },
    onError: (e) => toast.error(e.message),
  })
  const leaveMut = useMutation({
    mutationFn: (id) => api.delete(`/tournaments/${id}/leave`),
    onSuccess: () => { qc.invalidateQueries(['tournaments']); toast.info('Left tournament') },
    onError: (e) => toast.error(e.message),
  })
  const startMut = useMutation({
    mutationFn: (id) => api.post(`/tournaments/${id}/start`),
    onSuccess: () => { qc.invalidateQueries(['tournaments']); toast.success('Tournament started!') },
    onError: (e) => toast.error(e.message),
  })

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 760 }}>
        <div className="flex-between" style={{ marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2>🏆 Tournaments</h2>
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>
            + Create Tournament
          </button>
        </div>

        <div className="tabs" style={{ marginBottom: '1rem' }}>
          {['registration','active','finished'].map(s => (
            <button key={s} className={`tab ${tab === s ? 'active' : ''}`} onClick={() => setTab(s)}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex-center" style={{ padding: '3rem' }}><span className="spinner" /></div>
        ) : tournaments.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🏆</div>
            No {tab} tournaments. {tab === 'registration' ? 'Create one to get started!' : ''}
          </div>
        ) : (
          tournaments.map(t => (
            <TournamentCard key={t.id} t={t} myId={me?.id}
              onJoin={id => joinMut.mutate(id)}
              onLeave={id => leaveMut.mutate(id)}
              onStart={id => startMut.mutate(id)}
            />
          ))
        )}
      </div>

      {showCreate && <CreateModal onClose={() => setShowCreate(false)} />}
    </div>
  )
}
