import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useAuthStore from '../store/authStore'
import { toast } from '../store/uiStore'

const AVATARS = [
  { index: 0, emoji: '🦁', color: '#f59e0b' },
  { index: 1, emoji: '🐅', color: '#10b981' },
  { index: 2, emoji: '🦅', color: '#3b82f6' },
  { index: 3, emoji: '🐘', color: '#8b5cf6' },
  { index: 4, emoji: '🦍', color: '#ef4444' },
  { index: 5, emoji: '🦏', color: '#14b8a6' },
  { index: 6, emoji: '🐆', color: '#eab308' },
  { index: 7, emoji: '🦓', color: '#22c55e' },
  { index: 8, emoji: '🦒', color: '#6366f1' },
  { index: 9, emoji: '🐃', color: '#ec4899' },
  { index: 10, emoji: '🦜', color: '#0ea5e9' },
  { index: 11, emoji: '🐊', color: '#f97316' },
]

export default function Register() {
  const [form, setForm] = useState({ email: '', username: '', password: '', avatarIndex: 0 })
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const register = useAuthStore((s) => s.register)
  const navigate = useNavigate()

  const change = (k, v) => {
    setForm((p) => ({ ...p, [k]: v }))
    setErrors((p) => ({ ...p, [k]: '' }))
  }

  const validate = () => {
    const e = {}
    if (!form.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) e.email = 'Enter a valid email'
    if (form.username.length < 3) e.username = 'At least 3 characters'
    if (!/^[a-zA-Z0-9_]+$/.test(form.username)) e.username = 'Letters, numbers and _ only'
    if (form.password.length < 8) e.password = 'At least 8 characters'
    return e
  }

  const submit = async (e) => {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) return setErrors(errs)
    setLoading(true)
    try {
      await register({ ...form, avatarIndex: Number(form.avatarIndex) })
      toast.success('Welcome to PlayZone Uganda!')
      navigate('/dashboard')
    } catch (err) {
      toast.error(err.message)
      setErrors({ form: err.message })
    } finally {
      setLoading(false)
    }
  }

  const selected = AVATARS[form.avatarIndex]

  return (
    <div
      className="flex-center"
      style={{ minHeight: 'calc(100dvh - 60px)', padding: '2rem 1rem' }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 440 }}>
        <h2 style={{ marginBottom: '0.25rem' }}>Create Account</h2>
        <p style={{ marginBottom: '1.5rem' }}>Join PlayZone Uganda — it's free.</p>

        {errors.form && <p className="form-error" style={{ marginBottom: '1rem' }}>{errors.form}</p>}

        {/* Avatar picker */}
        <div className="input-group" style={{ marginBottom: '1rem' }}>
          <span className="input-label">Choose Your Avatar</span>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {AVATARS.map((a) => (
              <button
                key={a.index}
                type="button"
                onClick={() => change('avatarIndex', a.index)}
                className="avatar avatar-sm"
                style={{
                  background: a.color,
                  outline: form.avatarIndex === a.index ? `2px solid var(--gold)` : '2px solid transparent',
                  outlineOffset: 2,
                  fontSize: '1rem',
                  cursor: 'pointer',
                }}
              >
                {a.emoji}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="flex-col gap-md">
          <div className="input-group">
            <label className="input-label">Email</label>
            <input
              className={`input ${errors.email ? 'input-error' : ''}`}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => change('email', e.target.value)}
            />
            {errors.email && <span className="form-error">{errors.email}</span>}
          </div>

          <div className="input-group">
            <label className="input-label">Username</label>
            <input
              className={`input ${errors.username ? 'input-error' : ''}`}
              type="text"
              autoComplete="username"
              placeholder="CoolPlayer256"
              value={form.username}
              onChange={(e) => change('username', e.target.value)}
            />
            {errors.username && <span className="form-error">{errors.username}</span>}
          </div>

          <div className="input-group">
            <label className="input-label">Password</label>
            <input
              className={`input ${errors.password ? 'input-error' : ''}`}
              type="password"
              autoComplete="new-password"
              placeholder="Min. 8 characters"
              value={form.password}
              onChange={(e) => change('password', e.target.value)}
            />
            {errors.password && <span className="form-error">{errors.password}</span>}
          </div>

          <button className="btn btn-primary btn-block btn-lg" disabled={loading}>
            {loading ? <span className="spinner spinner-sm" /> : 'Create Account'}
          </button>
        </form>

        <p className="text-sm text-secondary" style={{ marginTop: '1rem', textAlign: 'center' }}>
          Already have an account?{' '}
          <Link to="/login" className="text-gold font-semibold">Log in</Link>
        </p>
      </div>
    </div>
  )
}
