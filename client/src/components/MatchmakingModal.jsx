import { useEffect, useRef, useState } from 'react'
import { getSocket } from '../lib/socket'

const LABELS = { matatu: 'Matatu 🃏', ludo: 'Ludo 🎲', chess: 'Chess ♟️' }

export default function MatchmakingModal({ gameType, onClose, onMatched }) {
  const [elapsed, setElapsed] = useState(0)
  const matchedRef = useRef(false)

  useEffect(() => {
    const socket = getSocket()
    if (!socket) return

    const onWaiting = (data) => {
      // still in queue
    }
    const onMatched = ({ room }) => {
      if (matchedRef.current) return
      matchedRef.current = true
      onMatched(room.code)
    }
    socket.on('matchmaking:waiting', onWaiting)
    socket.on('matchmaking:matched', onMatched)
    socket.on('matchmaking:error', ({ error }) => {
      alert(error)
      onClose()
    })

    socket.emit('matchmaking:join', { gameType })

    const timer = setInterval(() => setElapsed((e) => e + 1), 1000)

    return () => {
      clearInterval(timer)
      socket.off('matchmaking:waiting', onWaiting)
      socket.off('matchmaking:matched', onMatched)
      socket.off('matchmaking:error')
      if (!matchedRef.current) socket.emit('matchmaking:leave')
    }
  }, [gameType])

  const cancel = () => {
    onClose()
  }

  return (
    <div className="overlay">
      <div className="modal" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>🔎</div>
        <h3>Finding an opponent...</h3>
        <p className="text-secondary text-sm" style={{ marginTop: '0.25rem' }}>
          {LABELS[gameType]} · {elapsed}s elapsed
        </p>
        <div style={{ margin: '1.5rem 0' }}>
          <span className="spinner" style={{ width: 32, height: 32, borderWidth: 3 }} />
        </div>
        <p className="text-xs text-muted" style={{ marginBottom: '1.25rem' }}>
          You'll be matched automatically with the next player in the queue.
        </p>
        <button className="btn btn-ghost btn-sm" onClick={cancel}>Cancel</button>
      </div>
    </div>
  )
}
