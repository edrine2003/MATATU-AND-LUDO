import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import api from '../lib/api'
import { connectSocket, disconnectSocket } from '../lib/socket'

const useAuthStore = create(
  persist(
    (set, get) => ({
      token: null,
      user: null,

      async login(credentials) {
        const data = await api.post('/auth/login', credentials)
        localStorage.setItem('pz_token', data.token)
        connectSocket(data.token)
        set({ token: data.token, user: data.user })
        return data.user
      },

      async register(payload) {
        const data = await api.post('/auth/register', payload)
        localStorage.setItem('pz_token', data.token)
        connectSocket(data.token)
        set({ token: data.token, user: data.user })
        return data.user
      },

      logout() {
        localStorage.removeItem('pz_token')
        disconnectSocket()
        set({ token: null, user: null })
      },

      setUser(user) {
        set({ user })
      },

      async refreshUser() {
        try {
          const data = await api.get('/users/me')
          set({ user: data.user })
        } catch {
          get().logout()
        }
      },
    }),
    {
      name: 'pz_auth',
      partialize: (s) => ({ token: s.token, user: s.user }),
      onRehydrateStorage: () => (state) => {
        // Reconnect socket after page reload if we have a saved token
        const token = localStorage.getItem('pz_token')
        if (token) connectSocket(token)
      },
    }
  )
)

export default useAuthStore
