import { useState, useEffect } from 'react'
import { subscribeToPush, unsubscribeFromPush, isPushSubscribed } from '../lib/pushManager'
import api from '../lib/api'
import { toast } from '../store/uiStore'

export default function NotificationSettings() {
  const [subscribed, setSubscribed] = useState(null) // null = checking
  const [loading, setLoading] = useState(false)
  const supported = 'serviceWorker' in navigator && 'PushManager' in window

  useEffect(() => {
    isPushSubscribed().then(setSubscribed)
  }, [])

  const toggle = async () => {
    setLoading(true)
    try {
      if (subscribed) {
        await unsubscribeFromPush()
        setSubscribed(false)
        toast.info('Push notifications disabled')
      } else {
        const result = await subscribeToPush()
        if (result.error) { toast.error(result.error); return }
        setSubscribed(true)
        toast.success('Push notifications enabled!')
      }
    } finally {
      setLoading(false)
    }
  }

  const sendTest = async () => {
    setLoading(true)
    try {
      await api.post('/push/test')
      toast.info('Test notification sent — check your notifications')
    } catch (e) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }

  if (!supported) {
    return (
      <div className="card" style={{ opacity: 0.6 }}>
        <h3 style={{ marginBottom: '0.4rem' }}>🔔 Push Notifications</h3>
        <p className="text-sm text-muted">Your browser does not support push notifications.</p>
      </div>
    )
  }

  return (
    <div className="card">
      <div className="flex-between" style={{ marginBottom: '0.5rem' }}>
        <h3>🔔 Push Notifications</h3>
        {subscribed !== null && (
          <span className={`badge ${subscribed ? 'badge-green' : 'badge-muted'}`}>
            {subscribed ? 'Enabled' : 'Disabled'}
          </span>
        )}
      </div>
      <p className="text-sm text-secondary" style={{ marginBottom: '1rem' }}>
        Get notified about friend requests, game invites, and tournament matches — even when the app is closed.
      </p>
      <div className="flex-center gap-sm" style={{ justifyContent: 'flex-start' }}>
        <button
          className={`btn btn-sm ${subscribed ? 'btn-ghost' : 'btn-primary'}`}
          onClick={toggle}
          disabled={loading || subscribed === null}
        >
          {loading ? <span className="spinner spinner-sm" /> : subscribed ? 'Disable Notifications' : 'Enable Notifications'}
        </button>
        {subscribed && (
          <button className="btn btn-ghost btn-sm" onClick={sendTest} disabled={loading}>
            Send Test
          </button>
        )}
      </div>
      <p className="text-xs text-muted" style={{ marginTop: '0.75rem' }}>
        You will receive notifications for: friend requests, game invites, tournament matches, and game results.
      </p>
    </div>
  )
}
