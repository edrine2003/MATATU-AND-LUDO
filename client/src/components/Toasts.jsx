import { useToasts } from '../store/uiStore'

const icons = { success: '✅', error: '⚠️', info: 'ℹ️' }

export default function Toasts() {
  const toasts = useToasts((s) => s.toasts)
  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span>{icons[t.kind]}</span>
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  )
}
