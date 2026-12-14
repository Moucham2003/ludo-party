import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager, sanitizeProfile, validToken } from './rooms.js';
import { validGameType } from '../../shared/games.js';

const PORT = Number(process.env.PORT || 3001);
const ORIGINS = (process.env.CLIENT_ORIGIN || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const corsOrigin = ORIGINS.includes('*') ? true : ORIGINS;

export function createServer() {
  const app = express();
  app.disable('x-powered-by');
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: corsOrigin, methods: ['GET', 'POST'] },
    maxHttpBufferSize: 64 * 1024,
    pingInterval: 20000,
    pingTimeout: 20000,
  });
  const rooms = new RoomManager(io);

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (corsOrigin === true || (origin && ORIGINS.includes(origin))) res.setHeader('Access-Control-Allow-Origin', origin || '*');
    next();
  });
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/stats', (_req, res) => res.json({ online: io.engine.clientsCount, ...rooms.stats() }));
  app.get('/api/room/:id', (req, res) => {
    const room = rooms.get(req.params.id);
    if (!room) return res.status(404).json({ exists: false });
    res.json({ exists: true, status: room.status, players: room.players.length });
  });

  // Optionally serve the built client from the same process (single-service deploys).
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (process.env.SERVE_CLIENT !== 'false' && fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { maxAge: '7d', index: false }));
    app.get(/^\/(?!socket\.io|api|health).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  let lastOnline = -1;
  const broadcastOnline = () => {
    const n = io.engine.clientsCount;
    if (n !== lastOnline) {
      lastOnline = n;
      io.emit('online', n);
    }
  };
  const onlineTimer = setInterval(broadcastOnline, 5000);
  onlineTimer.unref?.();

  io.on('connection', (socket) => {
    socket.data = { roomId: null, pid: null, profile: { name: 'Guest', avatar: '🦊' } };
    socket.emit('online', io.engine.clientsCount);

    const ackFn = (cb) => (typeof cb === 'function' ? cb : () => {});
    const currentRoom = () => (socket.data.roomId ? rooms.get(socket.data.roomId) : null);
    const isHost = (room) => room && socket.data.pid && room.hostPid === socket.data.pid;

    const leaveCurrent = () => {
      const room = currentRoom();
      if (!room) return;
      socket.leave(room.channel);
      if (socket.data.pid) room.leave(socket.data.pid);
      else {
        room.spectators.delete(socket.id);
        room.leaveVoice(socket.id);
        room.broadcast();
      }
      socket.data.roomId = null;
      socket.data.pid = null;
    };

    const enter = (room, { profile, token }) => {
      if (socket.data.roomId && socket.data.roomId !== room.id) leaveCurrent();
      socket.data.profile = sanitizeProfile(profile);
      socket.join(room.channel);
      socket.data.roomId = room.id;
      let role = 'spectator';
      let p = validToken(token) ? room.playerByToken(token) : null;
      if (p) {
        // reconnect: take over the seat (kick an older socket using the same identity)
        if (p.socketId && p.socketId !== socket.id) {
          const old = io.sockets.sockets.get(p.socketId);
          if (old) {
            old.emit('room:replaced');
            old.leave(room.channel);
            old.data.roomId = null;
            old.data.pid = null;
          }
        }
        if (room.status === 'lobby') Object.assign(p, socket.data.profile);
        room.setConnected(p.pid, true, socket.id);
        role = 'player';
      } else if (room.status === 'lobby' && room.players.length < 4 && validToken(token)) {
        p = room.addPlayer(socket.data.profile, token, socket.id);
        room.systemMessage(`${p.name} joined the room.`);
        role = 'player';
      } else {
        room.spectators.set(socket.id, socket.data.profile);
      }
      socket.data.pid = p ? p.pid : null;
      room.broadcast();
      return { ok: true, roomId: room.id, role, pid: socket.data.pid, chat: room.chat };
    };

    socket.on('room:create', (data = {}, cb) => {
      const ack = ackFn(cb);
      if (!validToken(data.token)) return ack({ error: 'Invalid session' });
      const room = rooms.create({ isPublic: false, settings: data.settings, gameType: data.gameType });
      ack(enter(room, data));
    });

    socket.on('room:join', (data = {}, cb) => {
      const ack = ackFn(cb);
      const room = rooms.get(data.roomId);
      if (!room) return ack({ error: 'Room not found. It may have expired.' });
      ack(enter(room, data));
    });

    socket.on('match:quick', (data = {}, cb) => {
      const ack = ackFn(cb);
      if (!validToken(data.token)) return ack({ error: 'Invalid session' });
      ack(enter(rooms.findPublicRoom(validGameType(data.gameType)), data));
    });

    socket.on('room:leave', (d, cb) => {
      // ignore a delayed leave for a room this socket already switched away from
      if (!(d?.roomId && d.roomId !== socket.data.roomId)) leaveCurrent();
      ackFn(cb)({ ok: true });
    });

    socket.on('room:addBot', (_d, cb) => {
      const room = currentRoom();
      if (!isHost(room)) return ackFn(cb)({ error: 'Only the host can add bots' });
      if (!room.addBot()) return ackFn(cb)({ error: 'Room is full' });
      room.broadcast();
      ackFn(cb)({ ok: true });
    });

    socket.on('room:kick', (data = {}, cb) => {
      const room = currentRoom();
      if (!isHost(room) || room.status !== 'lobby') return ackFn(cb)({ error: 'Not allowed' });
      const target = room.player(data.pid);
      if (!target || target.pid === socket.data.pid) return ackFn(cb)({ error: 'Not allowed' });
      if (target.socketId) io.sockets.sockets.get(target.socketId)?.emit('room:kicked');
      room.removePlayer(target.pid);
      room.broadcast();
      ackFn(cb)({ ok: true });
    });

    socket.on('room:settings', (data = {}, cb) => {
      const room = currentRoom();
      if (!isHost(room) || room.status === 'playing' || room.isPublic) return ackFn(cb)({ error: 'Not allowed' });
      room.configure(data.gameType, data.settings);
      room.broadcast();
      ackFn(cb)({ ok: true });
    });

    socket.on('room:start', (_d, cb) => {
      const room = currentRoom();
      if (!isHost(room)) return ackFn(cb)({ error: 'Only the host can start' });
      const err = room.start();
      ackFn(cb)(err ? { error: err } : { ok: true });
    });

    socket.on('room:rematch', (_d, cb) => {
      const room = currentRoom();
      if (!isHost(room) || room.status !== 'over') return ackFn(cb)({ error: 'Only the host can start a rematch' });
      const err = room.start();
      ackFn(cb)(err ? { error: err } : { ok: true });
    });

    socket.on('room:lobby', (_d, cb) => {
      const room = currentRoom();
      if (!isHost(room) || room.status !== 'over') return ackFn(cb)({ error: 'Not allowed' });
      room.backToLobby();
      ackFn(cb)({ ok: true });
    });

    socket.on('game:roll', (_d, cb) => {
      const room = currentRoom();
      if (!room || !socket.data.pid) return ackFn(cb)({ error: 'Not in a game' });
      ackFn(cb)(room.act(socket.data.pid, 'roll'));
    });

    socket.on('game:move', (data = {}, cb) => {
      const room = currentRoom();
      if (!room || !socket.data.pid) return ackFn(cb)({ error: 'Not in a game' });
      ackFn(cb)(room.act(socket.data.pid, 'move', data));
    });

    socket.on('chat:send', (data = {}, cb) => {
      const room = currentRoom();
      if (!room) return ackFn(cb)({ error: 'Not in a room' });
      const p = socket.data.pid ? room.player(socket.data.pid) : null;
      const sender = p ? { pid: p.pid, name: p.name, avatar: p.avatar } : { socketId: socket.id, ...socket.data.profile };
      ackFn(cb)(room.addChat(sender, data));
    });

    let lastReaction = 0;
    socket.on('reaction', (data = {}) => {
      const room = currentRoom();
      const emoji = String(data.emoji || '').slice(0, 8);
      if (!room || !emoji || Date.now() - lastReaction < 600) return;
      lastReaction = Date.now();
      io.to(room.channel).emit('reaction', { from: socket.data.pid || socket.id, emoji, name: socket.data.profile.name });
    });

    // ---------------------------------------------------------------- WebRTC voice signaling
    const voiceId = () => socket.data.pid || socket.id;
    const socketForVoiceId = (room, id) => {
      const p = room.player(id);
      return p ? p.socketId : room.spectators.has(id) ? id : null;
    };

    socket.on('voice:join', (_d, cb) => {
      const room = currentRoom();
      if (!room) return ackFn(cb)({ error: 'Not in a room' });
      const me = voiceId();
      const peers = [...room.voice.keys()].filter((id) => id !== me);
      room.voice.set(me, { muted: false, speaking: false });
      socket.to(room.channel).emit('voice:peer-joined', { id: me });
      room.broadcast();
      ackFn(cb)({ ok: true, id: me, peers });
    });

    socket.on('voice:leave', () => {
      const room = currentRoom();
      if (room) room.leaveVoice(voiceId());
    });

    socket.on('voice:signal', (data = {}) => {
      const room = currentRoom();
      if (!room || !room.voice.has(voiceId()) || !room.voice.has(data.to)) return;
      const target = socketForVoiceId(room, data.to);
      if (target) io.to(target).emit('voice:signal', { from: voiceId(), data: data.data });
    });

    socket.on('voice:state', (data = {}) => {
      const room = currentRoom();
      const v = room?.voice.get(voiceId());
      if (!v) return;
      v.muted = !!data.muted;
      v.speaking = !v.muted && !!data.speaking;
      io.to(room.channel).emit('voice:state', { id: voiceId(), muted: v.muted, speaking: v.speaking });
    });

    socket.on('disconnect', () => {
      const room = currentRoom();
      if (!room) return;
      if (socket.data.pid) room.setConnected(socket.data.pid, false);
      else {
        room.spectators.delete(socket.id);
        room.leaveVoice(socket.id);
        room.broadcast();
      }
    });
  });

  return { app, server, io, rooms };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { server } = createServer();
  server.listen(PORT, () => console.log(`Ludo server listening on http://localhost:${PORT}`));
}
