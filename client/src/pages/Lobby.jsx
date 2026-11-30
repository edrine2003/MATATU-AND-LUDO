import { useState, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import useAuthStore from '../store/authStore'
import { getSocket } from '../lib/socket'
import { toast } from '../store/uiStore'
import CreateRoomModal from '../components/CreateRoomModal'
import MatchmakingModal from '../components/MatchmakingModal'

const GAMES = [
  { slug: 'all', label: 'All Games', emoji: '🎮' },
  { slug: 'matatu', label: 'Matatu', emoji: '🃏', color: '#f59e0b' },
  { slug: 'ludo', label: 'Ludo', emoji: '🎲', color: '#10b981' },
  { slug: 'chess', label: 'Chess', emoji: '♟️', color: '#8b5cf6' },
]

export default function Lobby() {
  const [params, setParams] = useSearchParams()
  const game = params.get('game') || 'all'
  const setGame = (g) => setParams(g === 'all' ? {} : { game: g })

  const [showCreate, setShowCreate] = useState(false)
  const [mmGame, setMmGame] = useState(null) // triggers matchmaking modal
  const [joiningCode, setJoiningCode] = useState('')
  const [joinErr, setJoinErr] = useState('')
  const [joining, setJoining] = useState(false)

  const navigate = useNavigate()
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['lobby', game],
    queryFn: () => api.get(`/rooms/lobby${game !== 'all' ? `?gameType=${game}` : ''}`),
    refetchInterval: 10000,
  })

  const rooms = data?.rooms || []

  // Listen for real-time room invites
  useEffect(() => {
    const socket = getSocket()
    if (!socket) return
    const handler = ({ roomCode, gameType, from }) => {
      toast.info(`${from.username} invited you to a ${gameType} room!`)
      // We could auto-open but instead just toast + user can join manually
    }
    socket.on('room:invited', handler)
    return () => socket.off('room:invited', handler)
  }, [])

  const handleJoinCode = async (e) => {
    e.preventDefault()
    if (!joiningCode.trim()) return
    setJoining(true)
    setJoinErr('')
    try {
      const data = await api.post(`/rooms/join/${joiningCode.trim().toUpperCase()}`)
      navigate(`/room/${data.room.code}`)
    } catch (err) {
      setJoinErr(err.message)
    } finally {
      setJoining(false)
    }
  }

  const handleJoinRoom = async (code) => {
    try {
      await api.post(`/rooms/join/${code}`)
      navigate(`/room/${code}`)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const colorFor = (g) => GAMES.find((x) => x.slug === g)?.color || '#f59e0b'
  const emojiFor = (g) => GAMES.find((x) => x.slug === g)?.emoji || '🎮'

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem' }}>
        <div className="flex-between" style={{ marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2>🕹️ Games Lobby</h2>
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>
            + Create Room
          </button>
        </div>

        {/* Join by code */}
        <form
          onSubmit={handleJoinCode}
          className="card"
          style={{ marginBottom: '1.25rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}
        >
          <input
            className="input"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="Enter room code (e.g. ABC123)"
            value={joiningCode}
            onChange={(e) => { setJoiningCode(e.target.value.toUpperCase()); setJoinErr('') }}
            maxLength={8}
          />
          <button className="btn btn-secondary btn-sm" disabled={joining}>
            {joining ? <span className="spinner spinner-sm" /> : 'Join Room'}
          </button>
          {joinErr && <span className="form-error w-full">{joinErr}</span>}
        </form>

        {/* Quick match */}
        <h3 style={{ marginBottom: '0.75rem' }}>Quick Match</h3>
        <div className="grid-3" style={{ marginBottom: '1.5rem' }}>
          {GAMES.filter((g) => g.slug !== 'all').map((g) => (
            <button
              key={g.slug}
              className="card card-hover"
              style={{ textAlign: 'center', borderTop: `3px solid ${g.color}`, cursor: 'pointer' }}
              onClick={() => setMmGame(g.slug)}
            >
              <div style={{ fontSize: '2rem' }}>{g.emoji}</div>
              <div className="font-semibold mt-sm">{g.label}</div>
              <div className="text-xs text-muted">Find opponent</div>
            </button>
          ))}
        </div>

        {/* Filter tabs */}
        <div className="tabs" style={{ marginBottom: '1rem' }}>
          {GAMES.map((g) => (
            <button
              key={g.slug}
              className={`tab ${game === g.slug ? 'active' : ''}`}
              onClick={() => setGame(g.slug)}
            >
              {g.emoji} {g.label}
            </button>
          ))}
        </div>

        {/* Open rooms */}
        <h3 style={{ marginBottom: '0.75rem' }}>Open Rooms ({rooms.length})</h3>

        {isLoading ? (
          <div className="flex-center" style={{ padding: '3rem' }}>
            <span className="spinner" />
          </div>
        ) : rooms.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🎮</div>
            No open rooms right now. Create one or use Quick Match!
          </div>
        ) : (
          <div className="flex-col gap-sm">
            {rooms.map((r) => (
              <div
                key={r.id}
                className="card card-hover"
                style={{ borderLeft: `4px solid ${colorFor(r.gameType)}` }}
              >
                <div className="flex-between">
                  <div className="flex-center gap-sm">
                    <span style={{ fontSize: '1.4rem' }}>{emojiFor(r.gameType)}</span>
                    <div>
                      <div className="font-semibold">
                        {r.gameType.charAt(0).toUpperCase() + r.gameType.slice(1)} Room
                        <span className="badge badge-muted text-xs" style={{ marginLeft: '0.5rem' }}>
                          {r.code}
                        </span>
                      </div>
                      <div className="text-xs text-secondary">
                        Host: {r.createdBy.username} · {r.members.length}/{r.maxPlayers} players
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={r.isFull}
                    onClick={() => handleJoinRoom(r.code)}
                  >
                    {r.isFull ? 'Full' : 'Join'}
                  </button>
                </div>
                {r.members.length > 0 && (
                  <div className="flex-center gap-xs" style={{ marginTop: '0.5rem', justifyContent: 'flex-start' }}>
                    {r.members.map((m) => (
                      <span
                        key={m.id}
                        className="avatar avatar-sm"
                        title={m.username}
                        style={{ background: m.avatar?.color }}
                      >
                        {m.avatar?.emoji}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <CreateRoomModal
          onClose={() => setShowCreate(false)}
          onCreated={(code) => navigate(`/room/${code}`)}
        />
      )}

      {mmGame && (
        <MatchmakingModal
          gameType={mmGame}
          onClose={() => setMmGame(null)}
          onMatched={(code) => { setMmGame(null); navigate(`/room/${code}`) }}
        />
      )}
    </div>
  )
}
