import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getSocket } from '../lib/socket'
import api from '../lib/api'
import useAuthStore from '../store/authStore'
import { toast } from '../store/uiStore'

export default function Friends() {
  const user = useAuthStore((s) => s.user)
  const navigate = useNavigate()
  const [friendships, setFriendships] = useState(null)
  const [onlineIds, setOnlineIds] = useState([])
  const [addUsername, setAddUsername] = useState('')
  const [addError, setAddError] = useState('')
  const [searchResults, setSearchResults] = useState([])

  // Load friends via socket
  useEffect(() => {
    const socket = getSocket()
    if (!socket) return

    const refresh = (list) => setFriendships(list)
    socket.emit('friends:list', refresh)
    socket.on('friends:newRequest', ({ friendship }) => {
      toast.info(`New friend request from ${friendship.user.username}!`)
      socket.emit('friends:list', refresh)
    })
    socket.on('friends:responded', () => socket.emit('friends:list', refresh))
    socket.on('friends:removed', () => socket.emit('friends:list', refresh))

    const onPresence = (ids) => setOnlineIds(ids)
    socket.on('presence:online', onPresence)

    return () => {
      socket.off('friends:newRequest')
      socket.off('friends:responded')
      socket.off('friends:removed')
      socket.off('presence:online', onPresence)
    }
  }, [])

  const search = async (e) => {
    e.preventDefault()
    if (addUsername.trim().length < 2) return
    setAddError('')
    try {
      const socket = getSocket()
      socket.emit('friends:request', { username: addUsername.trim() }, (res) => {
        if (res?.error) return setAddError(res.error)
        toast.success(`Friend request sent to ${addUsername.trim()}!`)
        setAddUsername('')
        socket.emit('friends:list', (list) => setFriendships(list))
      })
    } catch {
      setAddError('Something went wrong')
    }
  }

  const respond = (friendshipId, action) => {
    const socket = getSocket()
    socket.emit('friends:respond', { friendshipId, action }, () => {
      socket.emit('friends:list', (list) => setFriendships(list))
    })
  }

  const remove = (friendshipId) => {
    const socket = getSocket()
    socket.emit('friends:remove', { friendshipId }, () => {
      socket.emit('friends:list', (list) => setFriendships(list))
    })
  }

  if (!friendships) {
    return (
      <div className="flex-center" style={{ minHeight: '60vh' }}>
        <span className="spinner" />
      </div>
    )
  }

  const accepted = friendships.filter((f) => f.status === 'accepted')
  const incoming = friendships.filter((f) => f.status === 'pending' && f.direction === 'received')
  const outgoing = friendships.filter((f) => f.status === 'pending' && f.direction === 'sent')

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 640 }}>
        <h2 style={{ marginBottom: '1rem' }}>👥 Friends</h2>

        {/* Add friend */}
        <form
          onSubmit={search}
          className="card"
          style={{ marginBottom: '1.5rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}
        >
          <input
            className="input"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="Add a friend by username..."
            value={addUsername}
            onChange={(e) => { setAddUsername(e.target.value); setAddError('') }}
          />
          <button className="btn btn-primary btn-sm" type="submit">Send Request</button>
          {addError && <span className="form-error w-full">{addError}</span>}
        </form>

        {/* Incoming requests */}
        {incoming.length > 0 && (
          <>
            <h3 style={{ marginBottom: '0.5rem' }}>
              Friend Requests <span className="badge badge-red">{incoming.length}</span>
            </h3>
            <div className="flex-col gap-sm" style={{ marginBottom: '1.5rem' }}>
              {incoming.map((f) => (
                <div key={f.id} className="card flex-between">
                  <div className="flex-center gap-sm">
                    <span className="avatar" style={{ background: f.user.avatar?.color }}>
                      {f.user.avatar?.emoji}
                    </span>
                    <span className="font-semibold">{f.user.username}</span>
                  </div>
                  <div className="flex-center gap-xs">
                    <button className="btn btn-success btn-sm" onClick={() => respond(f.id, 'accept')}>Accept</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => respond(f.id, 'reject')}>Reject</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Friends */}
        <h3 style={{ marginBottom: '0.5rem' }}>
          Your Friends ({accepted.length})
        </h3>
        {accepted.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">👥</div>
            No friends yet — add someone above to get started!
          </div>
        ) : (
          <div className="flex-col gap-sm" style={{ marginBottom: '1.5rem' }}>
            {accepted.map((f) => {
              const isOnline = onlineIds.includes(f.user.id)
              return (
                <div key={f.id} className="card flex-between">
                  <div className="flex-center gap-sm">
                    <span className="avatar" style={{ background: f.user.avatar?.color }}>
                      {f.user.avatar?.emoji}
                    </span>
                    <div>
                      <div className="font-semibold">{f.user.username}</div>
                      <div className="text-xs" style={{ color: isOnline ? 'var(--green)' : 'var(--text-muted)' }}>
                        {isOnline ? <><span className="online-dot" /> Online</> : 'Offline'}
                      </div>
                    </div>
                  </div>
                  <div className="flex-center gap-xs">
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => handleCreateAndInvite(f, navigate)}
                    >
                      Invite
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => remove(f.id)}>✕</button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Outgoing */}
        {outgoing.length > 0 && (
          <>
            <h3 style={{ marginBottom: '0.5rem' }}>Pending Invites Sent ({outgoing.length})</h3>
            <div className="flex-col gap-sm">
              {outgoing.map((f) => (
                <div key={f.id} className="card flex-between" style={{ opacity: 0.7 }}>
                  <div className="flex-center gap-sm">
                    <span className="avatar avatar-sm" style={{ background: f.user.avatar?.color }}>
                      {f.user.avatar?.emoji}
                    </span>
                    <span className="font-semibold">{f.user.username}</span>
                    <span className="badge badge-muted text-xs">Awaiting response</span>
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => remove(f.id)}>Cancel</button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

async function handleCreateAndInvite(friend, navigate) {
  try {
    const data = await api.post('/rooms', { gameType: 'matatu', isPrivate: true })
    const socket = getSocket()
    socket?.emit('room:invite', { friendId: friend.user.id, roomCode: data.room.code })
    toast.success(`Room ${data.room.code} created — ${friend.user.username} invited!`)
    navigate(`/room/${data.room.code}`)
  } catch (err) {
    toast.error(err.message)
  }
}
