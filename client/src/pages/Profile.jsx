import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import useAuthStore from '../store/authStore'
import api from '../lib/api'
import { toast } from '../store/uiStore'
import NotificationSettings from '../components/NotificationSettings'

const AVATARS = Array.from({ length: 12 }, (_, i) => i)
const EMOJIS = ['🦁', '🐅', '🦅', '🐘', '🦍', '🦏', '🐆', '🦓', '🦒', '🐃', '🦜', '🐊']
const COLORS = [
  '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6',
  '#eab308', '#22c55e', '#6366f1', '#ec4899', '#0ea5e9', '#f97316',
]

export default function Profile() {
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const qc = useQueryClient()

  const { data } = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get('/users/me'),
  })
  const profile = data?.user || user
  const stats = profile?.stats

  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ bio: '', avatarIndex: 0 })

  const startEdit = () => {
    setForm({ bio: profile.bio || '', avatarIndex: profile.avatar?.index ?? 0 })
    setEditing(true)
  }

  const mutation = useMutation({
    mutationFn: (body) => api.patch('/users/me', body),
    onSuccess: (data) => {
      setUser(data.user)
      qc.invalidateQueries(['me'])
      setEditing(false)
      toast.success('Profile updated!')
    },
    onError: (err) => toast.error(err.message),
  })

  const save = () => mutation.mutate({ bio: form.bio, avatarIndex: Number(form.avatarIndex) })

  const gameRows = [
    { key: 'matatu', label: '🃏 Matatu', color: '#f59e0b' },
    { key: 'ludo', label: '🎲 Ludo', color: '#10b981' },
    { key: 'chess', label: '♟️ Chess', color: '#8b5cf6' },
  ]

  if (!profile) return null

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 640 }}>
        {/* Header card */}
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          {editing ? (
            <div className="flex-col gap-md">
              <h3>Edit Profile</h3>
              {/* Avatar picker */}
              <div className="input-group">
                <span className="input-label">Avatar</span>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {AVATARS.map((i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, avatarIndex: i }))}
                      className="avatar avatar-sm"
                      style={{
                        background: COLORS[i],
                        outline: form.avatarIndex === i ? '2px solid var(--gold)' : '2px solid transparent',
                        outlineOffset: 2,
                        fontSize: '1rem',
                        cursor: 'pointer',
                      }}
                    >
                      {EMOJIS[i]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="input-group">
                <label className="input-label">Bio</label>
                <textarea
                  className="input"
                  rows={3}
                  maxLength={200}
                  placeholder="Tell other players about yourself..."
                  value={form.bio}
                  onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                />
                <span className="text-xs text-muted">{form.bio.length}/200</span>
              </div>

              <div className="flex-center gap-sm" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={save} disabled={mutation.isPending}>
                  {mutation.isPending ? <span className="spinner spinner-sm" /> : 'Save Changes'}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <span className="avatar avatar-xl" style={{ background: profile.avatar?.color }}>
                {profile.avatar?.emoji}
              </span>
              <div style={{ flex: 1 }}>
                <h2>{profile.username}</h2>
                <p>{profile.bio || <span className="text-muted">No bio yet.</span>}</p>
                <p className="text-xs text-muted" style={{ marginTop: '0.25rem' }}>
                  Joined {new Date(profile.createdAt).toLocaleDateString('en-UG', { year: 'numeric', month: 'long' })}
                </p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={startEdit}>Edit</button>
            </div>
          )}
        </div>

        {/* Rating */}
        <div className="card" style={{ marginBottom: '1.5rem', textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--gold)' }}>
            {stats?.rating ?? 1000}
          </div>
          <div className="text-secondary text-sm">ELO Rating</div>
        </div>

        {/* Per-game stats */}
        <h3 style={{ marginBottom: '0.75rem' }}>Game Stats</h3>
        <div className="flex-col gap-sm" style={{ marginBottom: '1.5rem' }}>
          {gameRows.map((g) => {
            const w = stats?.[g.key]?.wins ?? 0
            const l = stats?.[g.key]?.losses ?? 0
            const total = w + l
            const pct = total ? Math.round((w / total) * 100) : 0
            return (
              <div key={g.key} className="card" style={{ borderLeft: `3px solid ${g.color}` }}>
                <div className="flex-between" style={{ marginBottom: '0.5rem' }}>
                  <span className="font-semibold">{g.label}</span>
                  <span className="text-sm text-muted">{total} matches</span>
                </div>
                <div className="flex-between">
                  <span className="text-sm"><span className="text-green font-semibold">{w}W</span> / <span className="text-red font-semibold">{l}L</span></span>
                  <span className="badge badge-gold">{pct}% win rate</span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Match history shortcut */}
        <div className="flex-center gap-sm" style={{ marginBottom: '1.5rem', justifyContent: 'flex-start' }}>
          <Link to="/history" className="btn btn-secondary btn-sm">📋 View Match History</Link>
        </div>

        {/* Notifications */}
        <NotificationSettings />
      </div>
    </div>
  )
}
