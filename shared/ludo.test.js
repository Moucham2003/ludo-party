import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from './ludo.js';
import { GameController } from './controller.js';

const game = (n = 2, settings = {}) => L.createGame({ colors: L.colorsForCount(n), settings });
const rollOk = (s, seat, v) => {
  const r = L.roll(s, seat, v);
  assert.ifError(r.error);
  return r.state;
};
const moveOk = (s, seat, t) => {
  const r = L.move(s, seat, t);
  assert.ifError(r.error);
  return r.state;
};
const withTokens = (s, tokens) => ({ ...s, tokens });

test('colors per player count', () => {
  assert.deepEqual(L.colorsForCount(2), ['red', 'yellow']);
  assert.deepEqual(L.colorsForCount(3), ['red', 'green', 'yellow']);
  assert.deepEqual(L.colorsForCount(4), ['red', 'green', 'yellow', 'blue']);
});

test('absolute positions wrap around the 52-square track', () => {
  assert.equal(L.absPos('red', 0), 0);
  assert.equal(L.absPos('green', 0), 13);
  assert.equal(L.absPos('blue', 13), 0);
  assert.equal(L.absPos('yellow', 50), 24);
  assert.equal(L.absPos('red', 51), null);
  assert.equal(L.absPos('red', -1), null);
});

test('a six is required to leave the base', () => {
  let s = game();
  s = rollOk(s, 0, 4);
  assert.equal(s.phase, 'pass');
  assert.equal(s.event.type, 'no-move');
  s = L.passTurn(s).state;
  assert.equal(s.turn, 1);
  s = rollOk(s, 1, 6);
  assert.equal(s.phase, 'move');
  assert.deepEqual(s.legal, [0, 1, 2, 3]);
  assert.equal(L.autoMoveToken(s), 0, 'all base tokens are equivalent');
  s = moveOk(s, 1, 2);
  assert.equal(s.tokens[1][2], 0);
  assert.equal(s.turn, 1, 'six grants another turn');
  assert.equal(s.phase, 'roll');
});

test('quick preset releases on a one', () => {
  let s = game(2, { preset: 'quick' });
  s = rollOk(s, 0, 1);
  assert.deepEqual(s.legal, [0, 1, 2, 3]);
});

test('rush preset starts tokens on the board', () => {
  const s = game(2, { preset: 'rush' });
  assert.deepEqual(s.tokens[0], [0, 0, 0, 0]);
});

test('turn passes after a normal move', () => {
  let s = withTokens(game(), [[5, -1, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 3);
  s = moveOk(s, 0, 0);
  assert.equal(s.tokens[0][0], 8);
  assert.equal(s.turn, 1);
});

test('rejects out-of-turn and illegal actions', () => {
  let s = game();
  assert.ok(L.roll(s, 1, 3).error);
  assert.ok(L.roll(s, 0, 7).error);
  assert.ok(L.move(s, 0, 0).error, 'cannot move before rolling');
  s = rollOk(s, 0, 6);
  assert.ok(L.roll(s, 0, 2).error, 'cannot roll twice');
  assert.ok(L.move(s, 1, 0).error);
  assert.ok(L.move(s, 0, 9).error);
});

test('capturing sends the opponent home and grants an extra turn', () => {
  // red at progress 10 (abs 10); yellow token at abs 12 => yellow progress (12-26+52)%52 = 38
  let s = withTokens(game(), [[10, -1, -1, -1], [38, -1, -1, -1]]);
  s = rollOk(s, 0, 2);
  s = moveOk(s, 0, 0);
  assert.equal(s.tokens[1][0], -1);
  assert.equal(s.event.captures.length, 1);
  assert.equal(s.turn, 0, 'capture bonus turn');
  assert.equal(s.stats[0].captures, 1);
  assert.equal(s.stats[1].captured, 1);
});

test('no capture on safe squares', () => {
  // abs 8 is a star. Yellow progress for abs 8 = (8-26+52)%52 = 34
  let s = withTokens(game(), [[5, -1, -1, -1], [34, -1, -1, -1]]);
  s = rollOk(s, 0, 3);
  s = moveOk(s, 0, 0);
  assert.equal(s.tokens[1][0], 34);
  assert.equal(s.turn, 1);
});

test('no capture on a start square', () => {
  // abs 26 is yellow's start; red progress 26 lands there
  let s = withTokens(game(), [[22, -1, -1, -1], [0, -1, -1, -1]]);
  s = rollOk(s, 0, 4);
  s = moveOk(s, 0, 0);
  assert.equal(s.tokens[1][0], 0);
});

test('captures every opponent token on the square', () => {
  let s = withTokens(game(), [[10, -1, -1, -1], [38, 38, -1, -1]]);
  s = rollOk(s, 0, 2);
  s = moveOk(s, 0, 0);
  assert.deepEqual(s.tokens[1], [-1, -1, -1, -1]);
});

test('team mates do not capture each other', () => {
  // 4 players, teams red+yellow vs green+blue
  let s = L.createGame({ colors: L.colorsForCount(4), settings: { teamMode: true } });
  s = withTokens(s, [[10, -1, -1, -1], [-1, -1, -1, -1], [38, -1, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 2);
  s = moveOk(s, 0, 0);
  assert.equal(s.tokens[2][0], 38);
});

test('exact roll needed to reach home', () => {
  let s = withTokens(game(), [[53, -1, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 4);
  assert.equal(s.phase, 'pass', '53 + 4 overshoots 56');
  s = withTokens(game(), [[53, -1, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 3);
  s = moveOk(s, 0, 0);
  assert.equal(s.tokens[0][0], L.HOME);
  assert.equal(s.turn, 0, 'reaching home grants an extra turn');
});

test('tokens in the home column are never captured', () => {
  // red at 52 (home column). Yellow passing through the same coordinates cannot exist; check absPos is null
  assert.equal(L.absPos('red', 52), null);
});

test('three sixes forfeits the turn', () => {
  let s = withTokens(game(), [[10, -1, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 6);
  s = moveOk(s, 0, 0);
  s = rollOk(s, 0, 6);
  s = moveOk(s, 0, 0);
  s = rollOk(s, 0, 6);
  assert.equal(s.event.type, 'three-sixes');
  assert.equal(s.phase, 'pass');
  s = L.passTurn(s).state;
  assert.equal(s.turn, 1);
  assert.equal(s.tokens[0][0], 22);
});

test('winner detection in a 2 player game', () => {
  let s = withTokens(game(), [[56, 56, 56, 55], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 1);
  s = moveOk(s, 0, 3);
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.winner.seats, [0]);
  assert.deepEqual(s.finished, [0, 1]);
});

test('placements continue in a 3 player game and finished players are skipped', () => {
  let s = withTokens(game(3), [[56, 56, 56, 55], [-1, -1, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 1);
  s = moveOk(s, 0, 3);
  assert.equal(s.phase, 'roll');
  assert.deepEqual(s.finished, [0]);
  assert.equal(s.turn, 1);
  s = rollOk(s, 1, 2);
  s = L.passTurn(s).state;
  assert.equal(s.turn, 2);
  s = rollOk(s, 2, 2);
  s = L.passTurn(s).state;
  assert.equal(s.turn, 1, 'seat 0 is skipped');
});

test('tokensToWin = 2 ends the game early', () => {
  let s = withTokens(game(2, { preset: 'quick' }), [[56, 55, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 1);
  s = moveOk(s, 0, 1);
  assert.equal(s.phase, 'over');
});

test('team mode: team wins when both members finish', () => {
  let s = L.createGame({ colors: L.colorsForCount(4), settings: { teamMode: true, tokensToWin: 1 } });
  s = withTokens(s, [[55, -1, -1, -1], [-1, -1, -1, -1], [56, -1, -1, -1], [-1, -1, -1, -1]]);
  s.finished = [2];
  s = rollOk(s, 0, 1);
  s = moveOk(s, 0, 0);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner.team, 0);
  assert.deepEqual(s.winner.seats, [0, 2]);
});

test('team mode is ignored with fewer than 4 players', () => {
  const s = game(2, { teamMode: true });
  assert.equal(s.teams, null);
  assert.equal(s.settings.teamMode, false);
});

test('settings are normalized', () => {
  const st = L.normalizeSettings({ tokensToWin: 9, turnTimer: 7, preset: 'nope', startOut: 'x' });
  assert.equal(st.tokensToWin, 4);
  assert.equal(st.turnTimer, 0);
  assert.equal(st.preset, 'custom');
  assert.equal(st.startOut, false);
});

test('bot prefers capturing', () => {
  let s = withTokens(game(), [[10, 30, -1, -1], [38, -1, -1, -1]]);
  s = rollOk(s, 0, 2);
  assert.equal(L.chooseBotMove(s, 0, () => 0), 0);
});

test('bot prefers finishing over plain progress', () => {
  let s = withTokens(game(), [[54, 20, -1, -1], [-1, -1, -1, -1]]);
  s = rollOk(s, 0, 2);
  assert.equal(L.chooseBotMove(s, 0, () => 0), 0);
});

test('full bot-vs-bot games always terminate with a valid winner', async () => {
  for (let g = 0; g < 200; g++) {
    const n = 2 + (g % 3);
    let s = L.createGame({ colors: L.colorsForCount(n), settings: { preset: ['classic', 'quick', 'rush'][g % 3], teamMode: g % 7 === 0 } });
    let steps = 0;
    while (s.phase !== 'over') {
      assert.ok(steps++ < 20000, 'game should finish');
      if (s.phase === 'roll') s = rollOk(s, s.turn, 1 + Math.floor(Math.random() * 6));
      else if (s.phase === 'pass') s = L.passTurn(s).state;
      else s = moveOk(s, s.turn, L.chooseBotMove(s, s.turn));
      // invariants
      for (const toks of s.tokens) for (const p of toks) assert.ok(p >= -1 && p <= 56);
    }
    assert.equal(s.finished.length, n);
    assert.equal(new Set(s.finished).size, n);
  }
});

test('controller plays a whole bot game on its own', async () => {
  await new Promise((resolve, reject) => {
    const realSetTimeout = globalThis.setTimeout;
    // speed up: run timers immediately
    globalThis.setTimeout = (fn) => realSetTimeout(fn, 0);
    const c = new GameController({
      colors: L.colorsForCount(4),
      settings: { preset: 'rush' },
      rollDie: () => 1 + Math.floor(Math.random() * 6),
      getMode: () => 'bot',
      onChange: (s) => {
        if (s.phase === 'over') {
          globalThis.setTimeout = realSetTimeout;
          try {
            assert.equal(s.finished.length, 4);
            resolve();
          } catch (e) {
            reject(e);
          }
        }
      },
    });
    c.start();
  });
});

test('controller rejects actions from the wrong seat', () => {
  const c = new GameController({
    colors: ['red', 'yellow'],
    settings: {},
    rollDie: () => 6,
    getMode: () => 'human',
    onChange: () => {},
  });
  assert.ok(c.roll(1).error);
  assert.ok(c.roll(0).ok);
  c.destroy();
});
