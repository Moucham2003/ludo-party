import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.MATCH_WAIT_MS = '300';
process.env.SERVE_CLIENT = 'false';
const { createServer } = await import('../src/index.js');
const { io: Client } = await import('socket.io-client');

let srv;
let url;
const clients = [];

before(async () => {
  srv = createServer();
  await new Promise((r) => srv.server.listen(0, r));
  url = `http://localhost:${srv.server.address().port}`;
});

after(async () => {
  clients.forEach((c) => c.close());
  for (const room of srv.rooms.rooms.values()) room.destroy();
  srv.io.close();
  await new Promise((r) => srv.server.close(r));
  clearInterval(srv.rooms.sweeper);
});

const token = () => crypto.randomBytes(12).toString('hex');
function connect() {
  const c = Client(url, { transports: ['websocket'], forceNew: true });
  clients.push(c);
  c.states = [];
  c.chat = [];
  c.on('room:state', (s) => c.states.push(s));
  c.on('chat:message', (m) => c.chat.push(m));
  return new Promise((r) => c.on('connect', () => r(c)));
}
const emit = (c, ev, data) => new Promise((r) => c.emit(ev, data, r));
const last = (c) => c.states[c.states.length - 1];
const waitFor = async (fn, ms = 3000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('timeout waiting for condition');
};

test('create, invite, start, play, chat, spectate and reconnect', async () => {
  const a = await connect();
  const b = await connect();
  const tA = token();
  const tB = token();

  const created = await emit(a, 'room:create', { token: tA, profile: { name: 'Alice', avatar: '🐼' }, settings: { preset: 'classic' } });
  assert.ok(created.ok);
  assert.match(created.roomId, /^[A-Z2-9]{6}$/);
  const roomId = created.roomId;

  // join via room id (what /room/:id link does)
  const joined = await emit(b, 'room:join', { roomId: roomId.toLowerCase(), token: tB, profile: { name: 'Bob<script>', avatar: 'x' } });
  assert.equal(joined.role, 'player');
  await waitFor(() => last(a)?.players.length === 2);
  const players = last(a).players;
  assert.equal(players[1].name, 'Bobscript', 'names are sanitized');
  assert.equal(players[1].avatar, '🦊', 'unknown avatars are replaced');
  assert.equal(last(a).hostPid, created.pid);

  // non-host cannot start / change settings
  assert.ok((await emit(b, 'room:start')).error);
  assert.ok((await emit(b, 'room:settings', { settings: { preset: 'quick' } })).error);
  assert.ok((await emit(a, 'room:settings', { settings: { preset: 'quick' } })).ok);
  await waitFor(() => last(b).settings.preset === 'quick');

  // unknown room
  assert.ok((await emit(b, 'room:join', { roomId: 'ZZZZZZ', token: tB })).error);
  // re-join the real room (the failed join must not lose the seat)
  assert.equal((await emit(b, 'room:join', { roomId, token: tB, profile: { name: 'Bob' } })).role, 'player');

  assert.ok((await emit(a, 'room:start')).ok);
  await waitFor(() => last(b)?.status === 'playing');
  const g = last(b).game;
  assert.equal(g.turn, 0);
  assert.deepEqual(g.seats, ['red', 'yellow']);

  // server-side validation: Bob (seat 1) cannot roll on Alice's turn
  assert.ok((await emit(b, 'game:roll')).error);
  assert.ok((await emit(a, 'game:roll')).ok);
  assert.ok((await emit(a, 'game:roll')).error, 'cannot roll twice');
  await waitFor(() => last(b).game.seq >= 1);

  // chat goes to everyone
  assert.ok((await emit(b, 'chat:send', { text: 'hello 👋' })).ok);
  await waitFor(() => a.chat.some((m) => m.text === 'hello 👋' && m.name === 'Bob'));
  assert.ok((await emit(b, 'chat:send', { text: 'spam' })).error, 'rate limited');
  assert.ok((await emit(b, 'chat:send', { text: '   ' })).error);

  // spectator joins mid-game
  const c = await connect();
  const spec = await emit(c, 'room:join', { roomId, token: token(), profile: { name: 'Cat' } });
  assert.equal(spec.role, 'spectator');
  assert.ok(spec.chat.some((m) => m.text === 'hello 👋'), 'chat history delivered');
  await waitFor(() => last(a).spectators.length === 1);
  assert.ok((await emit(c, 'game:roll')).error, 'spectators cannot play');

  // disconnect + reconnect keeps the seat
  b.close();
  await waitFor(() => last(a).players.find((p) => p.pid === joined.pid)?.connected === false);
  const b2 = await connect();
  const re = await emit(b2, 'room:join', { roomId, token: tB, profile: { name: 'Bob' } });
  assert.equal(re.role, 'player');
  assert.equal(re.pid, joined.pid);
  await waitFor(() => last(a).players.find((p) => p.pid === joined.pid)?.connected === true);
});

test('quick match fills with bots and starts automatically', async () => {
  const a = await connect();
  const res = await emit(a, 'match:quick', { token: token(), profile: { name: 'Solo' } });
  assert.equal(res.role, 'player');
  await waitFor(() => last(a)?.status === 'playing', 3000);
  const s = last(a);
  assert.equal(s.players.length, 4);
  assert.equal(s.players.filter((p) => p.isBot).length, 3);
  assert.equal(s.game.seats.length, 4);
});

test('host can add and kick bots, leaving mid-game hands seat to a bot', async () => {
  const a = await connect();
  const r = await emit(a, 'room:create', { token: token(), profile: { name: 'Host' } });
  assert.ok((await emit(a, 'room:addBot')).ok);
  await waitFor(() => last(a).players.length === 2);
  const bot = last(a).players[1];
  assert.ok(bot.isBot);
  assert.ok((await emit(a, 'room:kick', { pid: bot.pid })).ok);
  await waitFor(() => last(a).players.length === 1);
  assert.ok((await emit(a, 'room:start')).error, 'needs 2 players');
  await emit(a, 'room:addBot');
  await emit(a, 'room:addBot');
  assert.ok((await emit(a, 'room:start')).ok);
  await waitFor(() => last(a).status === 'playing');
  const room = srv.rooms.get(r.roomId);
  assert.equal(room.modeOf(0), 'human');
  await emit(a, 'room:leave');
  assert.equal(room.modeOf(0), 'bot');
});

test('voice signaling is relayed between room members only', async () => {
  const a = await connect();
  const b = await connect();
  const r = await emit(a, 'room:create', { token: token(), profile: { name: 'A' } });
  await emit(b, 'room:join', { roomId: r.roomId, token: token(), profile: { name: 'B' } });
  const ja = await emit(a, 'voice:join');
  assert.deepEqual(ja.peers, []);
  const jb = await emit(b, 'voice:join');
  assert.deepEqual(jb.peers, [ja.id]);
  const got = new Promise((res) => a.once('voice:signal', res));
  b.emit('voice:signal', { to: ja.id, data: { sdp: { type: 'offer', sdp: 'x' } } });
  const msg = await got;
  assert.equal(msg.from, jb.id);
  assert.equal(msg.data.sdp.type, 'offer');
  const st = new Promise((res) => a.once('voice:state', res));
  b.emit('voice:state', { muted: false, speaking: true });
  assert.equal((await st).speaking, true);
});

test('snakes & ladders rooms: create, switch game, play, and separate quick match', async () => {
  const a = await connect();
  const r = await emit(a, 'room:create', { token: token(), profile: { name: 'Snek' }, gameType: 'snakes', settings: { board: 'wild' } });
  await waitFor(() => last(a)?.gameType === 'snakes');
  assert.equal(last(a).settings.board, 'wild');
  // host can switch the game in the lobby and back
  assert.ok((await emit(a, 'room:settings', { gameType: 'ludo', settings: { preset: 'quick' } })).ok);
  await waitFor(() => last(a).gameType === 'ludo' && last(a).settings.preset === 'quick');
  assert.ok((await emit(a, 'room:settings', { gameType: 'snakes', settings: { board: 'classic', sixExtra: false } })).ok);
  await waitFor(() => last(a).gameType === 'snakes' && last(a).settings.sixExtra === false);
  await emit(a, 'room:addBot');
  assert.ok((await emit(a, 'room:start')).ok);
  await waitFor(() => last(a).status === 'playing');
  assert.equal(last(a).game.kind, 'snakes');
  assert.ok((await emit(a, 'game:move', { token: 0 })).error, 'no token moves in snakes');
  assert.ok((await emit(a, 'game:roll')).ok);
  await waitFor(() => last(a).game.event?.seat === 0);
  assert.ok(last(a).game.pos[0] > 0);
  assert.ok(srv.rooms.get(r.roomId));

  const b = await connect();
  const q = await emit(b, 'match:quick', { token: token(), gameType: 'snakes', profile: { name: 'Q' } });
  const c = await connect();
  const q2 = await emit(c, 'match:quick', { token: token(), profile: { name: 'L' } });
  assert.notEqual(q.roomId, q2.roomId, 'ludo and snakes queues are separate');
  assert.equal(srv.rooms.get(q.roomId).gameType, 'snakes');
});
