import { useState, useEffect } from 'react'

function fmt(ms) {
  if (ms === null || ms === undefined) return null
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/**
 * ChessClock — shows two clocks (white and black).
 * timeLeft: { w: ms, b: ms } | null
 * turn: 'w' | 'b'
 * active: bool (clock is running)
 */
export default function ChessClock({ timeLeft, turn, active }) {
  // Count down locally between server updates
  const [local, setLocal] = useState(timeLeft)
  useEffect(() => { setLocal(timeLeft) }, [timeLeft])

  useEffect(() => {
    if (!local || !active) return
    const id = setInterval(() => {
      setLocal(prev => {
        if (!prev) return prev
        const newVal = Math.max(0, prev[turn] - 1000)
        return { ...prev, [turn]: newVal }
      })
    }, 1000)
    return () => clearInterval(id)
  }, [turn, active, !!local])

  if (!local) return null

  const wStr = fmt(local.w)
  const bStr = fmt(local.b)
  const wLow = local.w < 30000
  const bLow = local.b < 30000

  return (
    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', padding: '0.5rem 1rem' }}>
      {[
        { color: 'w', label: '⬜', str: wStr, active: turn === 'w' && active, low: wLow },
        { color: 'b', label: '⬛', str: bStr, active: turn === 'b' && active, low: bLow },
      ].map(({ color, label, str, active: a, low }) => (
        <div
          key={color}
          style={{
            padding: '0.4rem 1rem',
            borderRadius: 8,
            border: `2px solid ${a ? (low ? '#ef4444' : '#f59e0b') : '#2a3a55'}`,
            background: a ? (low ? 'rgba(239,68,68,.12)' : 'rgba(245,158,11,.1)') : '#111827',
            fontFamily: 'monospace',
            fontSize: '1.3rem',
            fontWeight: 800,
            color: low ? '#ef4444' : a ? '#f59e0b' : '#94a3b8',
            minWidth: 80,
            textAlign: 'center',
            transition: 'all 300ms',
          }}
        >
          {label} {str}
        </div>
      ))}
    </div>
  )
}
