import { NavLink } from 'react-router-dom'

const items = [
  { to: '/dashboard', icon: '🏠', label: 'Home', end: true },
  { to: '/lobby', icon: '🕹️', label: 'Games' },
  { to: '/tournaments', icon: '🏆', label: 'Cups' },
  { to: '/leaderboard', icon: '📊', label: 'Ranks' },
  { to: '/friends', icon: '👥', label: 'Friends' },
]

export default function BottomNav() {
  return (
    <nav className="bottom-nav">
      {items.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          end={i.end}
          className={({ isActive }) =>
            `bottom-nav-item ${isActive ? 'active' : ''}`
          }
        >
          <span style={{ fontSize: '1.2rem' }}>{i.icon}</span>
          {i.label}
        </NavLink>
      ))}
    </nav>
  )
}
