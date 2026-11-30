# PlayZone Uganda — Development Guide

## Architecture

```
matatu/
├── server/                      # Node.js + Express + Socket.IO + Prisma
│   ├── prisma/schema.prisma     # 14-model SQLite schema
│   └── src/
│       ├── routes/              # 10 REST route files
│       │   ├── auth.routes.js       register, login
│       │   ├── user.routes.js       profile, search
│       │   ├── friend.routes.js     add, accept, reject
│       │   ├── room.routes.js       create, join, lobby, rematch
│       │   ├── leaderboard.routes.js
│       │   ├── wallet.routes.js     demo balance, top-up
│       │   ├── tournament.routes.js bracket, join, start, results
│       │   ├── history.routes.js    match history, single match detail
│       │   ├── push.routes.js       VAPID key, subscribe, unsubscribe, test
│       │   └── admin.routes.js      stats, users, matches, sessions, activity
│       ├── sockets/
│       │   ├── index.js         presence, friends, invites, matchmaking, chat
│       │   └── matchmaking.js   queue-based automatic pairing
│       ├── games/
│       │   ├── matatu/          pure engine + manager + socket handler + rematch
│       │   ├── ludo/            pure engine + manager + socket handler
│       │   ├── chess/           chess.js wrapper + manager + socket handler
│       │   └── tournament/      single-elimination bracket engine
│       └── utils/
│           ├── auth.js          JWT sign/verify, bcrypt, Express + Socket middleware
│           ├── push.js          Web Push notification helper (web-push)
│           └── serialize.js     public user/profile/avatar serialization
│
└── client/                      # React 18 + Vite + Zustand + React Query + chess.js
    ├── public/
    │   └── sw.js                Service Worker (push notifications)
    └── src/
        ├── pages/               17 pages
        │   ├── Landing.jsx          public homepage
        │   ├── Login.jsx / Register.jsx
        │   ├── Dashboard.jsx        player home with stats
        │   ├── Lobby.jsx            game rooms + quick match
        │   ├── Room.jsx             pre-game room + chat + ready-up
        │   ├── MatatuGame.jsx       full Matatu game screen
        │   ├── LudoGame.jsx         full Ludo board screen
        │   ├── ChessGame.jsx        full Chess board screen
        │   ├── ChessReplay.jsx      step-through chess replay
        │   ├── Profile.jsx          profile edit + stats + notifications
        │   ├── Leaderboard.jsx      ELO rankings per game
        │   ├── Wallet.jsx           demo balance + transactions
        │   ├── Friends.jsx          friend list + invites
        │   ├── Tournaments.jsx      create/join/view brackets
        │   ├── History.jsx          personal match history
        │   └── Admin.jsx            platform management panel
        ├── components/          Navbar, BottomNav, Toasts, RequireAuth,
        │                        CreateRoomModal, MatchmakingModal, NotificationSettings
        ├── lib/
        │   ├── api.js           Axios client (auto-auth header)
        │   ├── socket.js        Socket.IO client
        │   └── pushManager.js   SW registration + push subscribe/unsubscribe
        └── store/
            ├── authStore.js     Zustand persist (token, user)
            └── uiStore.js       Toast queue
```

## Quick Start

**Terminal 1 — Backend:**
```bash
cd server
node src/index.js
```
API: http://localhost:4000

**Terminal 2 — Frontend:**
```bash
cd client
npm run dev
```
App: http://localhost:5173

## Run E2E Tests (all pass)
```bash
cd client
node tests/matatu-e2e.mjs
node tests/chess-e2e.mjs
node tests/ludo-e2e.mjs
node tests/tournament-e2e.mjs
```

## Admin Panel
Visit `/admin` while logged in. By default any authenticated user can access it
(suitable for dev). Set `ADMIN_USERNAMES=username1,username2` in `server/.env`
to restrict access.

## Push Notifications
VAPID keys are pre-generated in `server/.env`. To regenerate:
```bash
node -e "const wp=require('web-push'); console.log(JSON.stringify(wp.generateVAPIDKeys()))"
```
Update `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in `.env`.

## Environment (`server/.env`)
```
DATABASE_URL="file:./dev.db"
JWT_SECRET="change-me-in-production"
JWT_EXPIRES_IN="7d"
PORT=4000
CLIENT_ORIGIN="http://localhost:5173"
VAPID_PUBLIC_KEY="..."
VAPID_PRIVATE_KEY="..."
VAPID_SUBJECT="mailto:admin@playzone.ug"
ADMIN_USERNAMES="AdminUser"   # optional, comma-separated
```
