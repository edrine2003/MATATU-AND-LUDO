import { create } from 'zustand'

let nextId = 1
export const useToasts = create((set, get) => ({
  toasts: [],
  push(message, kind = 'info') {
    const id = nextId++
    set({ toasts: [...get().toasts, { id, message, kind }] })
    setTimeout(() => {
      set({ toasts: get().toasts.filter((t) => t.id !== id) })
    }, 4000)
  },
}))

export const toast = {
  success: (m) => useToasts.getState().push(m, 'success'),
  error: (m) => useToasts.getState().push(m, 'error'),
  info: (m) => useToasts.getState().push(m, 'info'),
}
