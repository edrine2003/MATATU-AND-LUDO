import { io } from 'socket.io-client'

let socket = null

// In development:  connect to same origin (Vite proxy handles it)
// In production:   connect to the Render backend URL directly
const WS_URL = import.meta.env.VITE_API_URL
  ? `https://${import.meta.env.VITE_API_URL}`
  : window.location.origin

export function getSocket() {
  return socket
}

export function connectSocket(token) {
  if (socket) socket.disconnect()
  socket = io(WS_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    // Reconnect automatically on drop (mobile background, network switch)
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  })

  socket.on('connect', () => {
    console.log('[socket] connected:', socket.id)
  })
  socket.on('disconnect', (reason) => {
    console.log('[socket] disconnected:', reason)
  })

  return socket
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect()
    socket = null
  }
}
