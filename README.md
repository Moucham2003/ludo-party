# Ludo Party 🎲🐍

A lightweight, real-time multiplayer Ludo game. Create a room, share the link, chat, talk over voice, and play with friends or bots.

- **Two games**: Ludo and **Snakes & Ladders** (Classic or Wild board, roll-again-on-6, exact finish). Pick one on the home screen; the host can switch games in the lobby. Quick match keeps a separate queue for each game
- **Online multiplayer** with Socket.IO: private rooms, invite links (`/room/ABC123`), a waiting lobby, host controls, 2–4 players
- **Play Online**: quick match with other players; bots fill empty seats after 15 s
- **Play vs Computer**: offline games against bots, or pass & play on one device; the game is saved and can be resumed
- **Server-side rules**: dice are rolled on the server and every move is validated there, so clients can't cheat
- **Reconnect**: reload or lose your connection and you get your seat back. While you're away a bot plays your turns
- **Spectators**: anyone who opens the link of a running game watches live
- **Text chat**: emoji, stickers, quick messages and timestamps; floating reactions over the board
- **Voice chat**: WebRTC peer-to-peer with mute, join/leave, connection status and a speaking indicator
- **Rules**: Classic, Quick and Rush presets, or custom rules (tokens to win, release on 1, start on the board, capture bonus, triple-six rule, 2 vs 2 teams, turn timer)
- **Funny feedback**: cartoon sounds for each event (slide whistle up a ladder, hiss and slide down a snake, bonk for a capture, buzzer for triple six, kazoo for a wasted roll, fanfare and party horn for a win, sad trombone for a loss), joke banners, emoji reactions, and a win/lose screen with emoji rain, 🥇🥈🥉 places (🥔 for last) and emoji stats
- **Extras**: dark/light theme, 4 board themes, synthesized sound effects (no audio files), XP levels, daily reward, stats, match history, rematch

## Project layout

```
shared/   Rules engines (ludo.js, snakes.js, registered in games.js) and the real-time game controller (controller.js), used by both sides
server/   Node + Express + Socket.IO: rooms, matchmaking, chat, voice signaling
client/   React + Vite + Tailwind front-end
```

## Run locally

Requires Node 18 or newer.

```bash
npm run install:all   # install server + client dependencies
npm run dev           # server on :3001, client on :5173
```

Open http://localhost:5173. To test multiplayer, open the invite link in a second tab or an incognito window. Each tab is its own player.

To try it from a phone on the same Wi-Fi, open `http://<your-computer-ip>:5173`. Voice chat needs HTTPS on any address other than localhost.

## Tests

```bash
npm test
```

- `shared/ludo.test.js`: rule tests (leaving base, captures, safe squares, exact roll to finish, triple six, teams, placements, winner detection, bot choices) plus 200 random full games checking invariants
- `shared/snakes.test.js`: Snakes & Ladders rules (board layout, ladders and snakes, the roll-again-on-6 cap, exact finish, ranking) plus 300 random games and a controller run
- `server/test/integration.test.js`: real Socket.IO clients test rooms, invites, host-only actions, server-side move validation, chat, spectators, reconnecting, quick match, kicking bots and voice signaling

## Deploy

### Option A: one service (simplest)

The server also serves the built client. This works on Render, Railway, Fly.io, or any Node host.

| Setting | Value |
| --- | --- |
| Build command | `npm run install:all && npm run build` |
| Start command | `npm start` |
| Env | `PORT` (usually set by the host) |

Leave `VITE_SERVER_URL` unset. The client then connects to the same origin.

### Option B: front-end and back-end deployed separately

**Backend** (Render / Railway / Fly, repo root as the working directory):

- Build: `npm install --prefix server`
- Start: `npm start --prefix server`
- Env: `CLIENT_ORIGIN=https://your-frontend.app` and `SERVE_CLIENT=false`

**Frontend** (Vercel / Netlify / Cloudflare Pages, base directory `client`):

- Build: `npm install && npm run build`, output directory `dist`
- Env: `VITE_SERVER_URL=https://your-backend.app`
- SPA rewrites are already included (`client/vercel.json`, `client/public/_redirects`)
- The client imports `../shared`. Netlify and Cloudflare clone the whole repo, so this works there. On Vercel, keep "Include files outside the root directory" enabled (it's the default).

### Environment variables

| Variable | Where | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | server | `3001` | HTTP port |
| `CLIENT_ORIGIN` | server | `*` | Allowed CORS origins, comma separated |
| `SERVE_CLIENT` | server | `true` | Serve `client/dist` if it exists |
| `MATCH_WAIT_MS` | server | `15000` | Quick-match wait before bots fill seats |
| `VITE_SERVER_URL` | client | same origin (`:3001` in dev) | Socket.IO server URL |
| `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | client | unset | Optional TURN server for voice behind strict NATs |

Rooms live in memory, so no database is needed. A room is deleted 10 minutes after everyone has left.

## Notes

- Voice chat uses a full mesh (everyone connects to everyone), which suits 2–4 players. Public STUN works for most networks. Add a TURN server for corporate or mobile networks that block peer-to-peer connections.
- Player profiles, stats and the saved offline game are stored in the browser (`localStorage`). There are no accounts: guests just play.

---

Developed by Moucham
