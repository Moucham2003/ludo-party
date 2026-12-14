import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from './snakes.js';
import { GameController } from './controller.js';
import { engineFor } from './games.js';

const game = (n = 2, settings = {}) => S.createGame({ colors: ['red', 'yellow', 'green', 'blue'].slice(0, n), settings });
const roll = (s, seat, v) => {
  const r = S.roll(s, seat, v);
  assert.ifError(r.error);
  return r.state;
};
const pass = (s) => S.passTurn(s).state;
const at = (s, pos) => ({ ...s, pos });

test('boards are consistent', () => {
  for (const [name, b] of Object.entries(S.BOARDS)) {
    for (const [from, to] of Object.entries(b.ladders)) assert.ok(Number(to) > Number(from) && to <= 100, `${name} ladder ${from}`);
    for (const [from, to] of Object.entries(b.snakes)) assert.ok(Number(to) < Number(from) && from < 100, `${name} snake ${from}`);
    for (const k of Object.keys(b.ladders)) assert.ok(!b.snakes[k], `${name}: ${k} is both a snake and a ladder`);
  }
});

test('plain move then the turn passes', () => {
  let s = roll(game(), 0, 3);
  assert.equal(s.pos[0], 3);
  assert.equal(s.event.via, null);
  assert.equal(s.phase, 'pass');
  s = pass(s);
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'roll');
});

test('ladders climb and snakes bite', () => {
  let s = roll(game(), 0, 4); // classic ladder 4 -> 14
  assert.equal(s.pos[0], 14);
  assert.equal(s.event.via, 'ladder');
  assert.equal(s.stats[0].ladders, 1);
  s = at(pass(s), [14, 13]);
  s = roll(s, 1, 4); // 17 is a snake to 7
  assert.equal(s.pos[1], 7);
  assert.equal(s.event.via, 'snake');
  assert.equal(s.event.to, 17);
  assert.equal(s.stats[1].snakes, 1);
});

test('six gives another roll, but not a third time in a row', () => {
  let s = roll(game(), 0, 6);
  assert.equal(s.event.extra, true);
  s = pass(s);
  assert.equal(s.turn, 0);
  s = pass(roll(s, 0, 6));
  assert.equal(s.turn, 0);
  s = roll(s, 0, 6);
  assert.equal(s.event.extra, false, 'third six ends the run');
  assert.equal(pass(s).turn, 1);
});

test('six extra turn can be disabled', () => {
  const s = roll(game(2, { sixExtra: false }), 0, 6);
  assert.equal(pass(s).turn, 1);
});

test('exact roll needed to finish', () => {
  let s = roll(at(game(), [97, 0]), 0, 5);
  assert.equal(s.event.type, 'stuck');
  assert.equal(s.event.need, 3);
  assert.equal(s.pos[0], 97);
  s = roll(at(game(), [97, 0]), 0, 3);
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.winner.seats, [0]);
});

test('without exact finish any overshoot wins', () => {
  const s = roll(at(game(2, { exactFinish: false }), [97, 0]), 0, 6);
  assert.equal(s.phase, 'over');
  assert.equal(s.pos[0], 100);
});

test('ranking orders the others by position', () => {
  const s = roll(at(game(3), [99, 40, 70]), 0, 1);
  assert.deepEqual(s.finished, [0, 2, 1]);
});

test('rejects invalid actions', () => {
  const s = game();
  assert.ok(S.roll(s, 1, 3).error);
  assert.ok(S.roll(s, 0, 0).error);
  assert.ok(S.roll(roll(s, 0, 2), 0, 2).error);
  assert.ok(S.move(s, 0, 0).error);
});

test('settings are normalized', () => {
  assert.deepEqual(S.normalizeSettings({ board: 'nope', turnTimer: 9, sixExtra: 'x' }), { board: 'classic', sixExtra: true, exactFinish: true, turnTimer: 0 });
  assert.equal(S.normalizeSettings({ board: 'wild' }).board, 'wild');
});

test('random games always end with a winner', () => {
  for (let g = 0; g < 300; g++) {
    let s = game(2 + (g % 3), { board: g % 2 ? 'wild' : 'classic', exactFinish: g % 4 !== 0 });
    let n = 0;
    while (s.phase !== 'over') {
      assert.ok(n++ < 50000);
      s = s.phase === 'roll' ? roll(s, s.turn, 1 + Math.floor(Math.random() * 6)) : pass(s);
      for (const p of s.pos) assert.ok(p >= 0 && p <= 100);
    }
    assert.equal(new Set(s.finished).size, s.seats.length);
  }
});

test('controller plays a bot game with the snakes engine', async () => {
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => realSetTimeout(fn, 0);
  try {
    await new Promise((resolve) => {
      const c = new GameController({
        engine: engineFor('snakes'),
        colors: ['red', 'yellow'],
        settings: { exactFinish: false },
        rollDie: () => 1 + Math.floor(Math.random() * 6),
        getMode: () => 'bot',
        onChange: (s) => s.phase === 'over' && resolve(),
      });
      c.start();
    });
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
});
