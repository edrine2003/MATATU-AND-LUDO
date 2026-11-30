import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import { getSocket } from '../lib/socket'
import useAuthStore from '../store/authStore'
import { toast } from '../store/uiStore'

const GAME_ROUTES = {
  matatu: (code) => `/play/matatu/${code}`,
  ludo:   (code) => `/play/ludo/${code}`,
  chess:  (code) => `/play/chess/${code}`,
}

export default function Room() {
  const { code } = useParams()
  const user = useAuthStore((s) => s.user)
  const navigate = useNavigate()

  const [room, setRoom] = useState(null)
  const [messages, setMessages] = useState([])
  const [chatInput, setChatInput] = useState('')
  const chatEndRef = useRef(null)
  const [copyFeedback, setCopyFeedback] = useState(false)

  const { data, isLoading, isError } = useQuery({
    queryKey: ['room', code],
    queryFn: () => api.get(`/rooms/${code}`),
  })

  useEffect(() => {
    if (data?.room) setRoom(data.room)
  }, [data])

  // ── Reconnection: if the game is already in_progress, go straight to it ──
  useEffect(() => {
    if (room?.status === 'in_progress' && GAME_ROUTES[room.gameType]) {
      navigate(GAME_ROUTES[room.gameType](code), { replace: true })
    }
  }, [room?.status, room?.gameType, code, navigate])

  // Socket
  useEffect(() => {
    const socket = getSocket()
    if (!socket || !code) return
    socket.emit('room:join', { roomCode: code })
    const onState = (r) => setRoom(r)
    const onChat = (msg) => setMessages((p) => [...p, msg])
    // If Matatu game starts, navigate everyone to the game page
    const onMatatuStarting = ({ roomCode: rc }) => {
      if (rc === code) navigate(GAME_ROUTES.matatu(code))
    }
    const onLudoStarting = ({ roomCode: rc }) => {
      if (rc === code) navigate(GAME_ROUTES.ludo(code))
    }
    const onChessStarting = ({ roomCode: rc }) => {
      if (rc === code) navigate(GAME_ROUTES.chess(code))
    }
    socket.on('room:state', onState)
    socket.on('room:chat', onChat)
    socket.on('matatu:starting', onMatatuStarting)
    socket.on('ludo:starting', onLudoStarting)
    socket.on('chess:starting', onChessStarting)
    return () => {
      socket.off('room:state', onState)
      socket.off('room:chat', onChat)
      socket.off('matatu:starting', onMatatuStarting)
      socket.off('ludo:starting', onLudoStarting)
      socket.off('chess:starting', onChessStarting)
    }
  }, [code, navigate])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleReady = async () => {
    try {
      await api.patch(`/rooms/${code}/ready`)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleLeave = async () => {
    try {
      await api.delete(`/rooms/${code}/leave`)
      navigate('/lobby')
    } catch {
      navigate('/lobby')
    }
  }

  const sendChat = (e) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    const socket = getSocket()
    socket?.emit('room:chat', { roomCode: code, content: chatInput.trim() })
    setChatInput('')
  }

  const copyCode = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopyFeedback(true)
      setTimeout(() => setCopyFeedback(false), 2000)
    })
  }

  // Host starts the game
  const handleStartGame = () => {
    const socket = getSocket()
    if (!socket) return
    const eventMap = { matatu: 'matatu:start', ludo: 'ludo:start', chess: 'chess:start' }
    const event = eventMap[room.gameType]
    if (event) socket.emit(event, { roomCode: code })
  }

  if (isLoading) {
    return (
      <div className="flex-center" style={{ minHeight: '60vh' }}>
        <span className="spinner" style={{ width: 36, height: 36 }} />
      </div>
    )
  }
  if (isError || (!isLoading && !room)) {
    return (
      <div className="flex-center flex-col gap-md" style={{ minHeight: '60vh' }}>
        <h3>Room not found</h3>
        <button className="btn btn-primary" onClick={() => navigate('/lobby')}>Back to Lobby</button>
      </div>
    )
  }

  const me = room.members.find((m) => m.id === user?.id)
  const isHost = room.isHost
  const allReady = room.members.length >= 2 && room.members.every((m) => m.isReady)
  const isSpectator = !me && room.status === 'in_progress'

  const gameLabel = { matatu: '🃏 Matatu', ludo: '🎲 Ludo', chess: '♟️ Chess' }[room.gameType]
  const gameRoute = GAME_ROUTES[room.gameType]

  // If the game is already in progress and we got here, navigate to the game
  useEffect(() => {
    if (room?.status === 'in_progress' && gameRoute) {
      navigate(gameRoute(code))
    }
  }, [room?.status])

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 640 }}>
        {/* Header */}
        <div className="card" style={{ marginBottom: '1rem' }}>
          <div className="flex-between" style={{ marginBottom: '0.5rem' }}>
            <h2>{gameLabel}</h2>
            <span className={`badge ${room.status === 'waiting' ? 'badge-blue' : 'badge-green'}`}>
              {room.status === 'waiting' ? 'Waiting' : room.status === 'in_progress' ? 'Playing' : 'Finished'}
            </span>
          </div>
          <div className="flex-between">
            <div className="flex-center gap-sm">
              <span className="text-sm text-secondary">Room code:</span>
              <span className="font-bold text-lg text-gold">{room.code}</span>
              <button className="btn btn-ghost btn-sm" onClick={copyCode}>
                {copyFeedback ? '✅' : '📋'}
              </button>
            </div>
            <div className="flex-center gap-sm">
              <span className="text-sm text-muted">{room.members.length}/{room.maxPlayers} players</span>
              {isSpectator && gameRoute && (
                <button className="btn btn-primary btn-sm" onClick={() => navigate(gameRoute(code))}>
                  👁️ Watch Live
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Players */}
        <h3 style={{ marginBottom: '0.75rem' }}>Players</h3>
        <div className="flex-col gap-sm" style={{ marginBottom: '1.25rem' }}>
          {room.members.map((m) => (
            <div key={m.id} className="card flex-between">
              <div className="flex-center gap-sm">
                <span className="avatar" style={{ background: m.avatar?.color }}>{m.avatar?.emoji}</span>
                <div>
                  <div className="font-semibold">
                    {m.username}
                    {m.id === user?.id && (
                      <span className="badge badge-muted text-xs" style={{ marginLeft: '0.4rem' }}>You</span>
                    )}
                    {room.createdBy.id === m.id && (
                      <span className="badge badge-gold text-xs" style={{ marginLeft: '0.4rem' }}>Host</span>
                    )}
                  </div>
                </div>
              </div>
              <span className={`badge ${m.isReady ? 'badge-green' : 'badge-muted'}`}>
                {m.isReady ? '✅ Ready' : 'Not ready'}
              </span>
            </div>
          ))}
          {Array.from({ length: room.maxPlayers - room.members.length }).map((_, i) => (
            <div key={i} className="card" style={{ opacity: 0.35, border: '1px dashed var(--border)' }}>
              <div className="flex-center" style={{ justifyContent: 'center' }}>
                <span className="text-muted text-sm">Waiting for player…</span>
              </div>
            </div>
          ))}
        </div>

        {/* Controls */}
        {room.status === 'waiting' && (
          <div className="card" style={{ marginBottom: '1.25rem' }}>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
              <div className="flex-center gap-sm">
                {me && (
                  <button
                    className={`btn btn-sm ${me.isReady ? 'btn-ghost' : 'btn-success'}`}
                    onClick={handleReady}
                  >
                    {me.isReady ? 'Unready' : '✅ Ready Up'}
                  </button>
                )}
                <button className="btn btn-ghost btn-sm" onClick={handleLeave}>Leave</button>
              </div>

              {isHost && (
                <div className="flex-center gap-sm">
                  {!allReady && (
                    <span className="text-xs text-muted">
                      {room.members.length < 2
                        ? 'Need at least 2 players'
                        : 'Waiting for all players to ready up'}
                    </span>
                  )}
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={!allReady}
                    onClick={handleStartGame}
                    title={!allReady ? 'All players must ready up first' : ''}
                  >
                    ▶ Start Game
                  </button>
                </div>
              )}
            </div>

            {allReady && isHost && (
              <p className="text-xs text-green" style={{ marginTop: '0.5rem' }}>
                ✅ All players are ready — you can start the game!
              </p>
            )}
            {allReady && !isHost && (
              <p className="text-xs text-secondary" style={{ marginTop: '0.5rem' }}>
                All ready — waiting for the host to start.
              </p>
            )}
          </div>
        )}

        {/* Chat */}
        <h3 style={{ marginBottom: '0.5rem' }}>Room Chat</h3>
        <div className="chat-window">
          <div className="chat-messages">
            {messages.length === 0 && (
              <span className="text-muted text-xs" style={{ alignSelf: 'center', marginTop: '1rem' }}>
                No messages yet. Say hello!
              </span>
            )}
            {messages.map((msg) => (
              <div key={msg.id} className="chat-bubble">
                <span className="sender">{msg.sender.username}</span>
                {msg.content}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <form className="chat-input-row" onSubmit={sendChat}>
            <input
              placeholder="Type a message…"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={500}
            />
            <button type="submit">Send</button>
          </form>
        </div>
      </div>
    </div>
  )
}
