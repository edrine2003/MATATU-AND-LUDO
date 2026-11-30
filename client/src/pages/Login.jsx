import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import useAuthStore from '../store/authStore'
import { toast } from '../store/uiStore'

export default function Login() {
  const [form, setForm] = useState({ login: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const login = useAuthStore((s) => s.login)
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from?.pathname || '/dashboard'

  const change = (k, v) => { setForm((p) => ({ ...p, [k]: v })); setError('') }

  const submit = async (e) => {
    e.preventDefault()
    if (!form.login || !form.password) return setError('Both fields are required')
    setLoading(true)
    try {
      await login(form)
      toast.success('Welcome back!')
      navigate(from, { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="flex-center"
      style={{ minHeight: 'calc(100dvh - 60px)', padding: '2rem 1rem' }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 400 }}>
        <h2 style={{ marginBottom: '0.25rem' }}>Log In</h2>
        <p style={{ marginBottom: '1.5rem' }}>Good to have you back.</p>

        {error && <p className="form-error" style={{ marginBottom: '1rem' }}>{error}</p>}

        <form onSubmit={submit} className="flex-col gap-md">
          <div className="input-group">
            <label className="input-label">Username or Email</label>
            <input
              className="input"
              type="text"
              autoComplete="username"
              placeholder="CoolPlayer256 or you@example.com"
              value={form.login}
              onChange={(e) => change('login', e.target.value)}
            />
          </div>

          <div className="input-group">
            <label className="input-label">Password</label>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Your password"
              value={form.password}
              onChange={(e) => change('password', e.target.value)}
            />
          </div>

          <button className="btn btn-primary btn-block btn-lg" disabled={loading}>
            {loading ? <span className="spinner spinner-sm" /> : 'Log In'}
          </button>
        </form>

        <p className="text-sm text-secondary" style={{ marginTop: '1rem', textAlign: 'center' }}>
          No account yet?{' '}
          <Link to="/register" className="text-gold font-semibold">Sign up free</Link>
        </p>
      </div>
    </div>
  )
}
