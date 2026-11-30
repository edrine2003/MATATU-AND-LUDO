/**
 * InGameChat — collapsible in-game chat panel.
 * Works in all three game screens via the existing room:chat socket event.
 */
import { useState, useEffect, useRef } from 'react'
import { getSocket } from '../lib/socket'
import useAuthStore from '../store/authStore'

export default function InGameChat({ roomCode, users = {} }) {
  const me = useAuthStore(s => s.user)
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [unread, setUnread] = useState(0)
  const endRef = useRef(null)

  useEffect(() => {
    const socket = getSocket()
    if (!socket || !roomCode) return
    const handler = (msg) => {
      setMessages(p => [...p.slice(-199), msg])
      if (!open) setUnread(u => u + 1)
    }
    socket.on('room:chat', handler)
    return () => socket.off('room:chat', handler)
  }, [roomCode, open])

  // Auto-scroll when open
  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  // Clear unread when opened
  useEffect(() => {
    if (open) setUnread(0)
  }, [open])

  const send = (e) => {
    e.preventDefault()
    const text = input.trim()
    if (!text) return
    const socket = getSocket()
    socket?.emit('room:chat', { roomCode, content: text })
    setInput('')
  }

  return (
    <div style={{
      position: 'fixed',
      bottom: 'calc(env(safe-area-inset-bottom) + 0.5rem)',
      right: '0.75rem',
      zIndex: 200,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-end',
      gap: '0.4rem',
      pointerEvents: 'none',
    }}>
      {/* Chat panel */}
      {open && (
        <div style={{
          width: 300,
          background: 'rgba(17,24,39,0.97)',
          border: '1px solid #2a3a55',
          borderRadius: 12,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(0,0,0,.6)',
          pointerEvents: 'all',
          maxHeight: 320,
        }}>
          {/* Header */}
          <div style={{
            padding: '0.5rem 0.75rem',
            borderBottom: '1px solid #2a3a55',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexShrink: 0,
          }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#94a3b8' }}>💬 Chat</span>
            <button onClick={() => setOpen(false)} style={{ color: '#64748b', fontSize: '0.9rem' }}>✕</button>
          </div>

          {/* Messages */}
          <div style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.5rem 0.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.3rem',
            scrollbarWidth: 'thin',
          }}>
            {messages.length === 0 && (
              <span style={{ fontSize: '0.72rem', color: '#475569', alignSelf: 'center', marginTop: '0.5rem' }}>
                No messages yet
              </span>
            )}
            {messages.map((msg, i) => {
              const isMe = msg.sender?.id === me?.id
              const u = users[msg.sender?.id] || msg.sender
              return (
                <div key={msg.id || i} style={{ display: 'flex', gap: '0.3rem', alignItems: 'flex-start' }}>
                  <span
                    className="avatar avatar-sm"
                    style={{ background: u?.avatar?.color || '#333', width: 20, height: 20, fontSize: '0.65rem', flexShrink: 0 }}
                  >
                    {u?.avatar?.emoji || '👤'}
                  </span>
                  <div>
                    <span style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: isMe ? 'var(--gold)' : '#94a3b8',
                      marginRight: '0.3rem',
                    }}>
                      {isMe ? 'You' : (u?.username || 'Player')}
                    </span>
                    <span style={{ fontSize: '0.78rem', color: '#e2e8f0', wordBreak: 'break-word' }}>
                      {msg.content}
                    </span>
                  </div>
                </div>
              )
            })}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={send}
            style={{
              display: 'flex',
              borderTop: '1px solid #2a3a55',
              flexShrink: 0,
            }}
          >
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              maxLength={300}
              placeholder="Say something…"
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                padding: '0.5rem 0.75rem',
                fontSize: '0.82rem',
                color: '#f1f5f9',
              }}
            />
            <button
              type="submit"
              style={{
                padding: '0 0.75rem',
                color: input.trim() ? 'var(--gold)' : '#475569',
                fontWeight: 700,
                fontSize: '0.82rem',
                transition: 'color 150ms',
              }}
            >
              Send
            </button>
          </form>
        </div>
      )}

      {/* Toggle button */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          background: open ? 'var(--gold)' : '#1a2235',
          border: `2px solid ${open ? 'var(--gold)' : '#2a3a55'}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '1.2rem',
          cursor: 'pointer',
          position: 'relative',
          boxShadow: '0 4px 16px rgba(0,0,0,.5)',
          pointerEvents: 'all',
          transition: 'all 200ms',
        }}
      >
        💬
        {unread > 0 && (
          <span style={{
            position: 'absolute',
            top: -4, right: -4,
            background: 'var(--red)',
            color: '#fff',
            borderRadius: '50%',
            width: 18, height: 18,
            fontSize: '0.65rem',
            fontWeight: 800,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
    </div>
  )
}
