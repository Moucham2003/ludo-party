// Pure Ludo rules engine shared by the server (authoritative) and the client (offline play).
// Every function returns a new state; nothing here mutates its input.

export const KIND = 'ludo';
export const COLORS = ['red', 'green', 'yellow', 'blue'];
export const START_OFFSET = { red: 0, green: 13, yellow: 26, blue: 39 };
export const TRACK_LENGTH = 52;
export const LAST_TRACK = 50; // last progress value on the shared track
export const HOME = 56; // progress value of a finished token (51..55 = home column)
export const BASE = -1;
export const SAFE_SQUARES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const TOKENS_PER_PLAYER = 4;

export const PRESETS = {
  classic: { tokensToWin: 4, startOut: false, releaseOnOne: false, threeSixes: true, captureBonus: true },
  quick: { tokensToWin: 2, startOut: false, releaseOnOne: true, threeSixes: true, captureBonus: true },
  rush: { tokensToWin: 2, startOut: true, releaseOnOne: true, threeSixes: false, captureBonus: true },
};

export const DEFAULT_SETTINGS = { preset: 'classic', ...PRESETS.classic, teamMode: false, turnTimer: 0 };

export function normalizeSettings(input = {}) {
  const preset = PRESETS[input.preset] ? input.preset : 'custom';
  const base = PRESETS[input.preset] || PRESETS.classic;
  const pick = (key) => (typeof input[key] === 'boolean' ? input[key] : base[key]);
  const ttw = Number(input.tokensToWin ?? base.tokensToWin);
  const timer = Number(input.turnTimer ?? 0);
  return {
    preset,
    tokensToWin: Number.isInteger(ttw) && ttw >= 1 && ttw <= 4 ? ttw : base.tokensToWin,
    startOut: pick('startOut'),
    releaseOnOne: pick('releaseOnOne'),
    threeSixes: pick('threeSixes'),
    captureBonus: pick('captureBonus'),
    teamMode: input.teamMode === true,
    turnTimer: [0, 15, 30, 45].includes(timer) ? timer : 0,
  };
}

/** Colors used for a given number of players, in turn order (clockwise). */
export function colorsForCount(n) {
  if (n === 2) return ['red', 'yellow'];
  if (n === 3) return ['red', 'green', 'yellow'];
  return COLORS.slice(0, 4);
}

/** Absolute square (0..51) of a token on the shared track, or null if off-track. */
export function absPos(color, progress) {
  if (progress < 0 || progress > LAST_TRACK) return null;
  return (START_OFFSET[color] + progress) % TRACK_LENGTH;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const ok = (state) => ({ state });
const fail = (error) => ({ error });

export function createGame({ colors, settings }) {
  const st = normalizeSettings(settings);
  if (!Array.isArray(colors) || colors.length < 2 || colors.length > 4) throw new Error('Need 2-4 players');
  const teamMode = st.teamMode && colors.length === 4;
  return {
    kind: KIND,
    seats: colors.slice(),
    teams: teamMode ? colors.map((_, i) => i % 2) : null,
    settings: { ...st, teamMode },
    tokens: colors.map(() => Array(TOKENS_PER_PLAYER).fill(st.startOut ? 0 : BASE)),
    turn: 0,
    turnId: 1,
    phase: 'roll', // roll | move | pass | over
    dice: null,
    sixes: 0,
    legal: [],
    finished: [], // seats in finishing order
    winner: null, // { seat } or { team }
    stats: colors.map(() => ({ sixes: 0, captures: 0, captured: 0, rolls: 0 })),
    seq: 0,
    event: null,
    deadline: null,
  };
}

export function isTeammate(state, a, b) {
  return a === b || (!!state.teams && state.teams[a] === state.teams[b]);
}

export function getLegalMoves(state, seat, dice) {
  const { releaseOnOne } = state.settings;
  const out = [];
  state.tokens[seat].forEach((p, i) => {
    if (p === BASE) {
      if (dice === 6 || (releaseOnOne && dice === 1)) out.push(i);
    } else if (p !== HOME && p + dice <= HOME) {
      out.push(i);
    }
  });
  return out;
}

/** Destination progress if `token` of `seat` moves with the current dice. */
export function targetOf(state, seat, token, dice = state.dice) {
  const p = state.tokens[seat][token];
  return p === BASE ? 0 : p + dice;
}

/**
 * If every legal move is equivalent (one token, or several tokens on the same square),
 * returns the token to move automatically; otherwise null.
 */
export function autoMoveToken(state) {
  if (state.phase !== 'move' || !state.legal.length) return null;
  const from = new Set(state.legal.map((i) => state.tokens[state.turn][i]));
  return from.size === 1 ? state.legal[0] : null;
}

export function roll(state, seat, value) {
  if (state.phase !== 'roll') return fail('Not time to roll');
  if (state.turn !== seat) return fail('Not your turn');
  if (!Number.isInteger(value) || value < 1 || value > 6) return fail('Invalid dice value');
  const s = clone(state);
  s.seq += 1;
  s.dice = value;
  s.deadline = null;
  s.stats[seat].rolls += 1;
  s.sixes = value === 6 ? s.sixes + 1 : 0;
  if (value === 6) s.stats[seat].sixes += 1;
  if (s.settings.threeSixes && s.sixes >= 3) {
    s.phase = 'pass';
    s.legal = [];
    s.event = { type: 'three-sixes', seat, dice: value, seq: s.seq };
    return ok(s);
  }
  s.legal = getLegalMoves(s, seat, value);
  s.phase = s.legal.length ? 'move' : 'pass';
  s.event = { type: s.legal.length ? 'roll' : 'no-move', seat, dice: value, seq: s.seq };
  return ok(s);
}

export function passTurn(state) {
  if (state.phase !== 'pass') return fail('Nothing to pass');
  const s = clone(state);
  s.seq += 1;
  advance(s, false);
  s.event = { type: 'pass', seat: state.turn, seq: s.seq };
  return ok(s);
}

export function move(state, seat, token) {
  if (state.phase !== 'move') return fail('Not time to move');
  if (state.turn !== seat) return fail('Not your turn');
  if (!state.legal.includes(token)) return fail('Illegal move');
  const s = clone(state);
  s.seq += 1;
  s.deadline = null;
  const color = s.seats[seat];
  const from = s.tokens[seat][token];
  const to = from === BASE ? 0 : from + s.dice;
  s.tokens[seat][token] = to;

  const captures = [];
  const abs = absPos(color, to);
  if (abs !== null && !SAFE_SQUARES.has(abs)) {
    s.seats.forEach((otherColor, o) => {
      if (isTeammate(s, seat, o)) return;
      s.tokens[o].forEach((p, j) => {
        if (absPos(otherColor, p) === abs) {
          s.tokens[o][j] = BASE;
          captures.push({ seat: o, token: j, from: p });
          s.stats[o].captured += 1;
        }
      });
    });
  }
  s.stats[seat].captures += captures.length;

  const reachedHome = to === HOME;
  let extra = s.dice === 6 || reachedHome || (captures.length > 0 && s.settings.captureBonus);
  let justFinished = false;
  const homeCount = s.tokens[seat].filter((p) => p === HOME).length;
  if (homeCount >= s.settings.tokensToWin && !s.finished.includes(seat)) {
    s.finished.push(seat);
    justFinished = true;
    extra = false;
  }
  s.event = { type: 'move', seat, token, from, to, captures, reachedHome, finished: justFinished, extra, seq: s.seq };

  checkGameOver(s);
  if (s.phase !== 'over') advance(s, extra);
  return ok(s);
}

function checkGameOver(s) {
  const n = s.seats.length;
  if (s.teams) {
    for (const team of [0, 1]) {
      const members = s.seats.map((_, i) => i).filter((i) => s.teams[i] === team);
      if (members.every((m) => s.finished.includes(m))) {
        const others = s.seats.map((_, i) => i).filter((i) => !s.finished.includes(i));
        others.sort((a, b) => progressScore(s, b) - progressScore(s, a));
        s.finished.push(...others);
        s.winner = { team, seats: members };
        s.phase = 'over';
        return;
      }
    }
    return;
  }
  const remaining = s.seats.map((_, i) => i).filter((i) => !s.finished.includes(i));
  if (remaining.length <= 1 || s.finished.length >= n - 1) {
    s.finished.push(...remaining);
    s.winner = { seat: s.finished[0], seats: [s.finished[0]] };
    s.phase = 'over';
  }
}

export function progressScore(s, seat) {
  return s.tokens[seat].reduce((sum, p) => sum + (p === BASE ? 0 : p + 1), 0);
}

function advance(s, extra) {
  s.legal = [];
  s.dice = null;
  s.deadline = null;
  s.phase = 'roll';
  s.turnId += 1;
  if (extra && !s.finished.includes(s.turn)) return;
  s.sixes = 0;
  const n = s.seats.length;
  let next = s.turn;
  for (let k = 0; k < n; k++) {
    next = (next + 1) % n;
    if (!s.finished.includes(next)) break;
  }
  s.turn = next;
}

// ---------------------------------------------------------------- AI

/** Number of opponent tokens that could land on absolute square `abs` with one roll. */
function threatsTo(state, seat, abs) {
  if (abs === null || SAFE_SQUARES.has(abs)) return 0;
  let count = 0;
  state.seats.forEach((color, o) => {
    if (isTeammate(state, seat, o)) return;
    state.tokens[o].forEach((p) => {
      const b = absPos(color, p);
      if (b === null) return;
      const dist = (abs - b + TRACK_LENGTH) % TRACK_LENGTH;
      if (dist >= 1 && dist <= 6 && p + dist <= LAST_TRACK) count += 1;
    });
  });
  return count;
}

export function scoreMove(state, seat, token) {
  const color = state.seats[seat];
  const from = state.tokens[seat][token];
  const to = targetOf(state, seat, token);
  const abs = absPos(color, to);
  let score = to * 0.6;
  if (to === HOME) score += 90;
  if (from === BASE) score += 65;
  if (from <= LAST_TRACK && to > LAST_TRACK && to !== HOME) score += 45;
  if (abs !== null && SAFE_SQUARES.has(abs)) score += 25;
  if (abs !== null && !SAFE_SQUARES.has(abs)) {
    state.seats.forEach((oc, o) => {
      if (isTeammate(state, seat, o)) return;
      state.tokens[o].forEach((p) => {
        if (absPos(oc, p) === abs) score += 110 + p;
      });
    });
  }
  const fromAbs = absPos(color, from);
  if (from !== BASE && threatsTo(state, seat, fromAbs) > 0) score += 35 + from * 0.3;
  if (to <= LAST_TRACK) score -= threatsTo(state, seat, abs) * 40;
  return score;
}

export function chooseBotMove(state, seat, random = Math.random) {
  let best = state.legal[0];
  let bestScore = -Infinity;
  for (const t of state.legal) {
    const sc = scoreMove(state, seat, t) + random() * 4;
    if (sc > bestScore) {
      bestScore = sc;
      best = t;
    }
  }
  return best;
}

export const STEP_MS = 120; // client animation time per square

/** How long clients need to animate an event before the next automatic action. */
export function animationMs(e) {
  if (!e || e.type !== 'move') return 0;
  const steps = e.from === BASE ? 1 : e.to - e.from;
  return steps * STEP_MS + (e.captures.length ? 350 : 0);
}
