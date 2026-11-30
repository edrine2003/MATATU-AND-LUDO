import { useState } from 'react'
import api from '../lib/api'
import { toast } from '../store/uiStore'

const GAMES = [
  { slug: 'matatu', label: 'Matatu', emoji: '🃏', color: '#f59e0b', max: 4 },
  { slug: 'ludo', label: 'Ludo', emoji: '🎲', color: '#10b981', max: 4 },
  { slug: 'chess', label: 'Chess', emoji: '♟️', color: '#8b5cf6', max: 2 },
]

export default function CreateRoomModal({ onClose, onCreated }) {
  const [gameType, setGameType] = useState('matatu')
  const [isPrivate, setIsPrivate] = useState(false)
  const [maxPlayers, setMaxPlayers] = useState(4)
  const [timeControl, setTimeControl] = useState(null) // chess only
  const [loading, setLoading] = useState(false)

  const TIME_CONTROLS = [
    { label: 'Untimed', value: null },
    { label: '1+0 Bullet', value: { minutes: 1, incrementSecs: 0 } },
    { label: '3+2 Blitz', value: { minutes: 3, incrementSecs: 2 } },
    { label: '5+3 Blitz', value: { minutes: 5, incrementSecs: 3 } },
    { label: '10+0 Rapid', value: { minutes: 10, incrementSecs: 0 } },
    { label: '15+10 Rapid', value: { minutes: 15, incrementSecs: 10 } },
  ]

  const pickGame = (g) => {
    setGameType(g.slug)
    setMaxPlayers(g.max)
    if (g.slug !== 'chess') setTimeControl(null)
  }

  const submit = async () => {
    setLoading(true)
    try {
      const body = { gameType, isPrivate, maxPlayers }
      if (gameType === 'chess' && timeControl) body.timeControl = timeControl
      const data = await api.post('/rooms', body)
      toast.success(`Room ${data.room.code} created!`)
      onCreated(data.room.code)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>✕</button>
        <h3 style={{ marginBottom: '1.25rem' }}>Create a Room</h3>

        <span className="input-label">Choose game</span>
        <div className="grid-3" style={{ margin: '0.5rem 0 1.25rem' }}>
          {GAMES.map((g) => (
            <button
              key={g.slug}
              onClick={() => pickGame(g)}
              className="card"
              style={{
                textAlign: 'center', cursor: 'pointer',
                border: gameType === g.slug ? `2px solid ${g.color}` : '1px solid var(--border)',
                padding: '0.75rem 0.5rem',
              }}
            >
              <div style={{ fontSize: '1.6rem' }}>{g.emoji}</div>
              <div className="text-xs font-semibold">{g.label}</div>
            </button>
          ))}
        </div>

        <div className="input-group" style={{ marginBottom: '1rem' }}>
          <span className="input-label">Max players</span>
          <div className="flex-center gap-sm">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                onClick={() => setMaxPlayers(n)}
                className={`btn btn-sm ${maxPlayers === n ? 'btn-primary' : 'btn-ghost'}`}
              >
                {n}
              </button>
            ))}
            <span className="text-xs text-muted">(Chess is always 2)</span>
          </div>
        </div>

        {gameType === 'chess' && (
          <div className="input-group" style={{ marginBottom: '1rem' }}>
            <span className="input-label">Time Control</span>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {TIME_CONTROLS.map((tc, i) => (
                <button key={i}
                  onClick={() => setTimeControl(tc.value)}
                  className={`btn btn-sm ${JSON.stringify(timeControl) === JSON.stringify(tc.value) ? 'btn-primary' : 'btn-ghost'}`}
                >
                  {tc.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <label
          className="flex-between card"
          style={{ marginBottom: '1.5rem', cursor: 'pointer', padding: '0.75rem 1rem' }}
        >
          <span className="text-sm">
            <span className="font-semibold">Private room</span>
            <span className="text-xs text-secondary" style={{ display: 'block' }}>
              Only players with the code can join
            </span>
          </span>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            style={{ width: 20, height: 20, accentColor: '#f59e0b' }}
          />
        </label>

        <button className="btn btn-primary btn-block" onClick={submit} disabled={loading}>
          {loading ? <span className="spinner spinner-sm" /> : 'Create Room'}
        </button>
      </div>
    </div>
  )
}
