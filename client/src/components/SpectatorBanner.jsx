export default function SpectatorBanner() {
  return (
    <div style={{
      background: 'rgba(59,130,246,.15)',
      border: '1px solid rgba(59,130,246,.4)',
      borderRadius: 8,
      padding: '0.4rem 1rem',
      fontSize: '0.8rem',
      color: '#93c5fd',
      display: 'flex',
      alignItems: 'center',
      gap: '0.5rem',
      flexShrink: 0,
    }}>
      <span>👁️</span> You are spectating this game
    </div>
  )
}
