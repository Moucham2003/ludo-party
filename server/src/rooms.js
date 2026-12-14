import crypto from 'node:crypto';
import * as L from '../../shared/ludo.js';
import { GameController } from '../../shared/controller.js';
import { engineFor, validGameType } from '../../shared/games.js';

export const AVATARS = ['🦊', '🐼', '🐯', '🐸', '🐵', '🦄', '🐙', '🐨', '🐰', '🐻', '🐧', '🦁', '🐲', '🐱', '🐶', '🦉'];
const BOT_NAMES = ['Robo Rani', 'Dicey Dan', 'Captain Six', 'Lady Luck', 'Turbo Tiku', 'Pixel Pari', 'Sir Rolls-a-lot', 'Bolt Bunny', 'Mango Max', 'Zippy Zoya'];
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 4;
const CHAT_HISTORY = 60;
const MATCH_WAIT_MS = Number(process.env.MATCH_WAIT_MS || 15000);
const LOBBY_DROP_MS = 45000; // remove a disconnected player from a lobby after this
const EMPTY_ROOM_MS = 10 * 60 * 1000; // delete rooms with no connected humans after this

export const rollDie = () => crypto.randomInt(1, 7);
const randomId = (len) => Array.from({ length: len }, () => ROOM_CHARS[crypto.randomInt(ROOM_CHARS.length)]).join('');

export function sanitizeProfile(p = {}) {
  const name = String(p.name || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 16);
  return { name: name || 'Guest', avatar: AVATARS.includes(p.avatar) ? p.avatar : AVATARS[0] };
}

export const validToken = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(t);

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.sweeper = setInterval(() => this.sweep(), 30000);
    this.sweeper.unref?.();
  }

  create({ isPublic = false, settings, gameType } = {}) {
    let id;
    do id = randomId(6);
    while (this.rooms.has(id));
    const room = new Room(this, id, { isPublic, settings, gameType });
    this.rooms.set(id, room);
    return room;
  }

  get(id) {
    return this.rooms.get(String(id || '').toUpperCase());
  }

  /** Public matchmaking: find an open public lobby or make one. */
  findPublicRoom(gameType = 'ludo') {
    for (const room of this.rooms.values()) {
      if (room.isPublic && room.gameType === gameType && room.status === 'lobby' && room.players.length < MAX_PLAYERS) return room;
    }
    return this.create({ isPublic: true, gameType, settings: {} });
  }

  delete(room) {
    room.destroy();
    this.rooms.delete(room.id);
  }

  sweep() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status === 'lobby') {
        const stale = room.players.filter((p) => !p.isBot && !p.connected && now - p.lastSeen > LOBBY_DROP_MS);
        stale.forEach((p) => room.removePlayer(p.pid));
      }
      const humansOnline = room.players.some((p) => !p.isBot && p.connected) || room.spectators.size > 0;
      if (!humansOnline && now - room.lastActive > EMPTY_ROOM_MS) this.delete(room);
      else if (!room.players.some((p) => !p.isBot) && room.spectators.size === 0) this.delete(room);
    }
  }

  stats() {
    let playing = 0;
    for (const r of this.rooms.values()) if (r.status === 'playing') playing++;
    return { rooms: this.rooms.size, playing };
  }
}

export class Room {
  constructor(manager, id, { isPublic, settings, gameType }) {
    this.manager = manager;
    this.io = manager.io;
    this.id = id;
    this.isPublic = isPublic;
    this.gameType = validGameType(gameType);
    this.settings = engineFor(this.gameType).normalizeSettings(settings);
    this.players = []; // { pid, token, name, avatar, isBot, connected, left, socketId, lastSeen }
    this.spectators = new Map(); // socketId -> { name, avatar }
    this.hostPid = null;
    this.status = 'lobby'; // lobby | playing | over
    this.controller = null;
    this.seatPids = [];
    this.chat = [];
    this.voice = new Map(); // pid|socketId -> { muted, speaking }
    this.matchStartsAt = null;
    this.matchTimer = null;
    this.lastActive = Date.now();
    this.gameNumber = 0;
    this.lastChat = new Map();
  }

  get channel() {
    return `room:${this.id}`;
  }

  player(pid) {
    return this.players.find((p) => p.pid === pid);
  }

  playerByToken(token) {
    return this.players.find((p) => !p.isBot && p.token === token);
  }

  seatOf(pid) {
    return this.seatPids.indexOf(pid);
  }

  colorOf(pid) {
    const seat = this.status === 'lobby' ? this.players.findIndex((p) => p.pid === pid) : this.seatOf(pid);
    if (seat < 0) return null;
    const count = this.status === 'lobby' ? Math.max(2, this.players.length) : this.seatPids.length;
    return L.colorsForCount(count)[seat] || null;
  }

  touch() {
    this.lastActive = Date.now();
  }

  // ------------------------------------------------------------ membership

  addPlayer(profile, token, socketId) {
    const p = {
      pid: 'p' + crypto.randomBytes(5).toString('hex'),
      token,
      ...sanitizeProfile(profile),
      isBot: false,
      connected: true,
      left: false,
      socketId,
      lastSeen: Date.now(),
    };
    this.players.push(p);
    if (!this.hostPid || !this.player(this.hostPid) || this.player(this.hostPid).isBot) this.hostPid = p.pid;
    this.touch();
    this.onLobbyChanged();
    return p;
  }

  addBot() {
    if (this.status !== 'lobby' || this.players.length >= MAX_PLAYERS) return null;
    const used = new Set(this.players.map((p) => p.name));
    const freeNames = BOT_NAMES.filter((n) => !used.has(n));
    const name = freeNames.length ? freeNames[crypto.randomInt(freeNames.length)] : 'Bot';
    const usedAvatars = new Set(this.players.map((p) => p.avatar));
    const freeAvatars = AVATARS.filter((a) => !usedAvatars.has(a));
    const bot = {
      pid: 'b' + crypto.randomBytes(5).toString('hex'),
      token: null,
      name,
      avatar: freeAvatars[crypto.randomInt(freeAvatars.length)] || '🤖',
      isBot: true,
      connected: true,
      left: false,
      socketId: null,
      lastSeen: Date.now(),
    };
    this.players.push(bot);
    this.onLobbyChanged();
    return bot;
  }

  removePlayer(pid) {
    const idx = this.players.findIndex((p) => p.pid === pid);
    if (idx < 0) return;
    const [p] = this.players.splice(idx, 1);
    this.leaveVoice(pid);
    if (this.hostPid === pid) this.hostPid = this.players.find((x) => !x.isBot)?.pid || null;
    if (p.socketId) {
      const s = this.io.sockets.sockets.get(p.socketId);
      if (s) {
        s.leave(this.channel);
        s.data.roomId = null;
        s.data.pid = null;
      }
    }
    this.onLobbyChanged();
  }

  /** Player chose to leave. In a game they are replaced by a bot. */
  leave(pid) {
    const p = this.player(pid);
    if (!p) return;
    if (this.status === 'lobby' || this.status === 'over') {
      this.removePlayer(pid);
    } else {
      p.left = true;
      p.connected = false;
      p.socketId = null;
      this.leaveVoice(pid);
      if (this.hostPid === pid) this.hostPid = this.players.find((x) => !x.isBot && !x.left)?.pid || pid;
      this.systemMessage(`${p.name} left the game — a bot takes over.`);
      this.controller?.refresh();
    }
    this.broadcast();
  }

  setConnected(pid, connected, socketId = null) {
    const p = this.player(pid);
    if (!p || p.isBot) return;
    p.connected = connected;
    p.socketId = connected ? socketId : null;
    p.lastSeen = Date.now();
    if (!connected) this.leaveVoice(pid);
    if (connected && p.left) p.left = false; // came back to their seat
    this.touch();
    if (this.status === 'playing') this.controller?.refresh();
    this.broadcast();
  }

  modeOf(seat) {
    const p = this.player(this.seatPids[seat]);
    if (!p || p.isBot || p.left) return 'bot';
    return p.connected ? 'human' : 'away';
  }

  // ------------------------------------------------------------ public matchmaking

  onLobbyChanged() {
    if (!this.isPublic || this.status !== 'lobby') return;
    const humans = this.players.filter((p) => !p.isBot).length;
    if (humans === 0) {
      clearTimeout(this.matchTimer);
      this.matchStartsAt = null;
      return;
    }
    if (this.players.length >= MAX_PLAYERS) {
      clearTimeout(this.matchTimer);
      this.matchStartsAt = null;
      setTimeout(() => this.status === 'lobby' && this.start(), 1200);
      return;
    }
    if (!this.matchStartsAt) {
      this.matchStartsAt = Date.now() + MATCH_WAIT_MS;
      this.matchTimer = setTimeout(() => {
        if (this.status !== 'lobby') return;
        while (this.players.length < MAX_PLAYERS) this.addBot();
        this.start();
      }, MATCH_WAIT_MS);
    }
  }

  // ------------------------------------------------------------ game

  canStart() {
    if (this.status === 'playing') return 'Game already running';
    if (this.players.length < 2) return 'Need at least 2 players';
    return null;
  }

  start() {
    const err = this.canStart();
    if (err) return err;
    clearTimeout(this.matchTimer);
    this.matchStartsAt = null;
    // drop players who abandoned the room before (re)starting
    this.players = this.players.filter((p) => p.isBot || !p.left);
    if (this.players.length < 2) {
      this.status = 'lobby';
      this.broadcast();
      return 'Need at least 2 players';
    }
    this.controller?.destroy();
    this.seatPids = this.players.map((p) => p.pid);
    const colors = L.colorsForCount(this.seatPids.length);
    this.status = 'playing';
    this.gameNumber += 1;
    this.controller = new GameController({
      engine: engineFor(this.gameType),
      colors,
      settings: this.settings,
      rollDie,
      getMode: (seat) => this.modeOf(seat),
      onChange: (state) => {
        this.touch();
        if (state.phase === 'over' && this.status === 'playing') this.status = 'over';
        this.broadcast();
      },
    });
    this.controller.start();
    return null;
  }

  /** Host changes the game or its rules while in the lobby. */
  configure(gameType, settings) {
    if (gameType) this.gameType = validGameType(gameType);
    this.settings = engineFor(this.gameType).normalizeSettings(settings);
  }

  backToLobby() {
    this.controller?.destroy();
    this.controller = null;
    this.status = 'lobby';
    this.players = this.players.filter((p) => p.isBot || (!p.left && p.connected));
    this.seatPids = [];
    this.broadcast();
  }

  act(pid, action, payload) {
    if (this.status !== 'playing' || !this.controller) return { error: 'Game is not running' };
    const seat = this.seatOf(pid);
    if (seat < 0) return { error: 'You are not playing in this game' };
    if (action === 'roll') return this.controller.roll(seat);
    if (action === 'move') return this.controller.move(seat, Number(payload?.token));
    return { error: 'Unknown action' };
  }

  // ------------------------------------------------------------ chat & voice

  addChat(sender, payload) {
    const now = Date.now();
    const key = sender.pid || sender.socketId;
    if (now - (this.lastChat.get(key) || 0) < 350) return { error: 'Slow down' };
    this.lastChat.set(key, now);
    const kind = payload?.kind === 'sticker' ? 'sticker' : 'text';
    const text = String(payload?.text || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, kind === 'sticker' ? 8 : 280);
    if (!text) return { error: 'Empty message' };
    const msg = {
      id: crypto.randomBytes(6).toString('hex'),
      kind,
      text,
      at: now,
      pid: sender.pid || null,
      name: sender.name,
      avatar: sender.avatar,
      color: sender.pid ? this.colorOf(sender.pid) : null,
      spectator: !sender.pid,
    };
    this.chat.push(msg);
    if (this.chat.length > CHAT_HISTORY) this.chat.shift();
    this.io.to(this.channel).emit('chat:message', msg);
    this.touch();
    return { ok: true };
  }

  systemMessage(text) {
    const msg = { id: crypto.randomBytes(6).toString('hex'), kind: 'system', text, at: Date.now() };
    this.chat.push(msg);
    if (this.chat.length > CHAT_HISTORY) this.chat.shift();
    this.io.to(this.channel).emit('chat:message', msg);
  }

  leaveVoice(id) {
    if (!this.voice.has(id)) return;
    this.voice.delete(id);
    this.io.to(this.channel).emit('voice:peer-left', { id });
    this.broadcast();
  }

  // ------------------------------------------------------------ snapshots

  snapshot() {
    const state = this.controller?.state || null;
    return {
      id: this.id,
      isPublic: this.isPublic,
      gameType: this.gameType,
      status: this.status,
      hostPid: this.hostPid,
      settings: this.settings,
      gameNumber: this.gameNumber,
      players: this.players.map((p) => ({
        pid: p.pid,
        name: p.name,
        avatar: p.avatar,
        isBot: p.isBot,
        connected: p.isBot || p.connected,
        left: p.left,
        color: this.colorOf(p.pid),
      })),
      seatPids: this.seatPids,
      spectators: [...this.spectators.values()].map((s) => ({ name: s.name, avatar: s.avatar })),
      voice: [...this.voice.entries()].map(([id, v]) => ({ id, ...v })),
      matchStartsAt: this.matchStartsAt,
      game: state,
      now: Date.now(),
    };
  }

  broadcast() {
    this.io.to(this.channel).emit('room:state', this.snapshot());
  }

  destroy() {
    clearTimeout(this.matchTimer);
    this.controller?.destroy();
  }
}
