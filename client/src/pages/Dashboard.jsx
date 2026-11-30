import { Link } from 'react-router-dom'
import useAuthStore from '../store/authStore'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

function StatBlock({ value, label }) {
  return (
    <div className="stat-block">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

const games = [
  { slug: 'matatu', name: 'Matatu', emoji: '🃏', color: '#f59e0b', desc: 'Ugandan card game' },
  { slug: 'ludo', name: 'Ludo', emoji: '🎲', color: '#10b981', desc: 'Race your pieces home' },
  { slug: 'chess', name: 'Chess', emoji: '♟️', color: '#8b5cf6', desc: 'Strategy & skill' },
]

export default function Dashboard() {
  const user = useAuthStore((s) => s.user)
  const { data, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get('/users/me'),
  })
  const profile = data?.user || user

  const stats = profile?.stats
  const wallet = profile?.wallet

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem' }}>
        {/* Welcome */}
        <div className="card" style={{ marginBottom: '1.5rem', display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <span
            className="avatar avatar-xl"
            style={{ background: profile?.avatar?.color || '#333' }}
          >
            {profile?.avatar?.emoji}
          </span>
          <div>
            <h2>Welcome back, <span className="text-gold">{profile?.username}</span>!</h2>
            <p>{profile?.bio || 'No bio yet — visit your profile to add one.'}</p>
            <div className="flex-center gap-sm" style={{ marginTop: '0.5rem', justifyContent: 'flex-start' }}>
              <span className="badge badge-gold">⭐ {stats?.rating ?? 1000} ELO</span>
              <Link to="/profile" className="btn btn-ghost btn-sm">Edit Profile</Link>
            </div>
          </div>
        </div>

        {/* Stats */}
        <h3 style={{ marginBottom: '0.75rem' }}>Your Stats</h3>
        <div className="grid-3" style={{ marginBottom: '1.5rem' }}>
          <StatBlock value={stats?.totalWins ?? 0} label="Total Wins" />
          <StatBlock value={stats?.totalLosses ?? 0} label="Total Losses" />
          <StatBlock
            value={
              stats && (stats.totalWins + stats.totalLosses) > 0
                ? Math.round((stats.totalWins / (stats.totalWins + stats.totalLosses)) * 100) + '%'
                : '—'
            }
            label="Win Rate"
          />
        </div>

        {/* Wallet quick view */}
        <div className="card flex-between" style={{ marginBottom: '1.5rem' }}>
          <div>
            <h3 className="text-gold">💳 Demo Wallet</h3>
            <p className="text-sm">Your practice balance</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--green)' }}>
              {wallet ? `${wallet.demoBalance.toLocaleString()} pts` : '—'}
            </div>
            <Link to="/wallet" className="text-xs text-gold">Manage →</Link>
          </div>
        </div>

        {/* Play now */}
        <h3 style={{ marginBottom: '0.75rem' }}>Play Now</h3>
        <div className="flex-col gap-sm" style={{ marginBottom: '1.5rem' }}>
          {games.map((g) => (
            <Link
              key={g.slug}
              to={`/lobby?game=${g.slug}`}
              className="card card-hover"
              style={{
                display: 'flex', alignItems: 'center', gap: '1rem',
                borderLeft: `4px solid ${g.color}`,
              }}
            >
              <span style={{ fontSize: '2rem' }}>{g.emoji}</span>
              <div style={{ flex: 1 }}>
                <div className="font-semibold">{g.name}</div>
                <div className="text-sm text-secondary">{g.desc}</div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <span className="btn btn-primary btn-sm">Quick Play</span>
              </div>
            </Link>
          ))}
        </div>

        {/* Quick links */}
        <div className="grid-2">
          <Link to="/leaderboard" className="card card-hover" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.8rem' }}>🏆</div>
            <div className="font-semibold mt-sm">Leaderboard</div>
            <p className="text-xs">See where you rank</p>
          </Link>
          <Link to="/friends" className="card card-hover" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.8rem' }}>👥</div>
            <div className="font-semibold mt-sm">Friends</div>
            <p className="text-xs">Invite & play</p>
          </Link>
        </div>
      </div>
    </div>
  )
}
