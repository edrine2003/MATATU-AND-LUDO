import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { toast } from '../store/uiStore'

const TOPUP_OPTIONS = [100, 500, 1000, 5000]

export default function Wallet() {
  const [amount, setAmount] = useState(500)
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['wallet'],
    queryFn: () => api.get('/wallet'),
  })

  const topup = useMutation({
    mutationFn: (amt) => api.post('/wallet/topup', { amount: amt }),
    onSuccess: () => {
      qc.invalidateQueries(['wallet'])
      qc.invalidateQueries(['me'])
      toast.success('Demo credits added!')
    },
    onError: (err) => toast.error(err.message),
  })

  const wallet = data?.wallet

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: '1.5rem', paddingBottom: '2rem', maxWidth: 640 }}>
        <h2 style={{ marginBottom: '1rem' }}>💳 Wallet</h2>

        {/* Balance card */}
        <div
          className="card"
          style={{
            marginBottom: '1.5rem',
            background: 'linear-gradient(135deg, #1a2235 0%, #2a1f3d 100%)',
            textAlign: 'center',
            padding: '2rem 1.5rem',
          }}
        >
          <div className="text-secondary text-sm">Demo Balance</div>
          <div style={{ fontSize: '3rem', fontWeight: 800, color: 'var(--green)', margin: '0.5rem 0' }}>
            {isLoading ? '…' : (wallet?.demoBalance ?? 0).toLocaleString()}
          </div>
          <div className="badge badge-gold">POINTS</div>
          <p className="text-xs text-muted" style={{ marginTop: '1rem' }}>
            🔒 Demo mode — no real money involved
          </p>
        </div>

        {/* Top up */}
        <h3 style={{ marginBottom: '0.75rem' }}>Add Demo Credits</h3>
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="flex-center gap-sm" style={{ flexWrap: 'wrap', marginBottom: '1rem' }}>
            {TOPUP_OPTIONS.map((n) => (
              <button
                key={n}
                className={`btn btn-sm ${amount === n ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setAmount(n)}
              >
                +{n.toLocaleString()}
              </button>
            ))}
          </div>
          <div className="flex-center gap-sm">
            <input
              className="input"
              type="number"
              min="1"
              max="10000"
              value={amount}
              onChange={(e) => setAmount(Math.min(10000, Math.max(1, Number(e.target.value) || 0)))}
              style={{ maxWidth: 120 }}
            />
            <button
              className="btn btn-success"
              onClick={() => topup.mutate(amount)}
              disabled={topup.isPending || amount <= 0}
            >
              {topup.isPending ? <span className="spinner spinner-sm" /> : `Add ${amount.toLocaleString()} pts`}
            </button>
          </div>
          <p className="text-xs text-muted" style={{ marginTop: '0.75rem' }}>
            These are practice points only. Real-money gaming will be added once the platform is licensed.
          </p>
        </div>

        {/* Transaction history */}
        <h3 style={{ marginBottom: '0.75rem' }}>Recent Activity</h3>
        {isLoading ? (
          <div className="flex-center" style={{ padding: '2rem' }}>
            <span className="spinner" />
          </div>
        ) : !wallet || wallet.transactions.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🧾</div>
            No transactions yet.
          </div>
        ) : (
          <div className="flex-col gap-xs">
            {wallet.transactions.map((t) => (
              <div key={t.id} className="card flex-between" style={{ padding: '0.75rem 1rem' }}>
                <div>
                  <div className="text-sm font-semibold">{t.description}</div>
                  <div className="text-xs text-muted">
                    {new Date(t.createdAt).toLocaleString('en-UG')}
                  </div>
                </div>
                <span className={`font-bold ${t.type === 'credit' ? 'text-green' : 'text-red'}`}>
                  {t.type === 'credit' ? '+' : '-'}{t.amount.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
