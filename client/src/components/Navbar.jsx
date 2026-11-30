import { Link, NavLink, useNavigate } from 'react-router-dom'
import useAuthStore from '../store/authStore'

const links = [
  { to: '/dashboard', label: 'Dashboard', end: true },
  { to: '/lobby', label: 'Games' },
  { to: '/tournaments', label: 'Tournaments' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/wallet', label: 'Wallet' },
  { to: '/friends', label: 'Friends' },
]

export default function Navbar() {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  return (
    <nav className="navbar">
      <div className="container navbar-inner">
        <Link to={user ? '/dashboard' : '/'} className="nav-logo">
          <span style={{ fontSize: '1.4rem' }}>🎮</span>
          <span className="font-bold text-lg">
            Play<span className="text-gold">Zone</span>
          </span>
        </Link>

        {user ? (
          <>
            <div className="nav-links">
              {links.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    `nav-link ${isActive ? 'active' : ''}`
                  }
                >
                  {l.label}
                </NavLink>
              ))}
            </div>

            <div className="flex-center gap-sm">
              <Link to="/profile" className="flex-center gap-xs">
                <span className="avatar avatar-sm" style={{ background: user.avatar?.color }}>
                  {user.avatar?.emoji}
                </span>
                <span className="nav-username text-sm font-semibold">{user.username}</span>
              </Link>
              <button className="btn btn-ghost btn-sm" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </>
        ) : (
          <div className="flex-center gap-sm">
            <Link to="/login" className="btn btn-ghost btn-sm">Log in</Link>
            <Link to="/register" className="btn btn-primary btn-sm">Sign up</Link>
          </div>
        )}
      </div>
    </nav>
  )
}
