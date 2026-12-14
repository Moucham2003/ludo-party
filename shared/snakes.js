// Pure Snakes & Ladders rules engine. Same shape as ludo.js so the GameController can drive it.

export const KIND = 'snakes';
export const LAST = 100;

export const BOARDS = {
  classic: {
    ladders: { 4: 14, 9: 31, 21: 42, 28: 84, 51: 67, 72: 91, 80: 99 },
    snakes: { 17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 79 },
  },
  wild: {
    ladders: { 3: 22, 8: 30, 20: 41, 28: 76, 50: 67, 71: 92, 80: 99 },
    snakes: { 16: 6, 37: 3, 47: 26, 49: 11, 56: 53, 64: 60, 87: 24, 93: 68, 95: 75, 98: 78 },
  },
};

// client animation timing, shared so the server waits for it before bots act
export const TIMING = { dice: 600, step: 150, slide: 800 };

export const DEFAULT_SETTINGS = { board: 'classic', sixExtra: true, exactFinish: true, turnTimer: 0 };

export function normalizeSettings(input = {}) {
  const timer = Number(input.turnTimer ?? 0);
  return {
    board: BOARDS[input.board] ? input.board : 'classic',
    sixExtra: typeof input.sixExtra === 'boolean' ? input.sixExtra : true,
    exactFinish: typeof input.exactFinish === 'boolean' ? input.exactFinish : true,
    turnTimer: [0, 15, 30, 45].includes(timer) ? timer : 0,
  };
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (error) => ({ error });

export function createGame({ colors, settings }) {
  if (!Array.isArray(colors) || colors.length < 2 || colors.length > 4) throw new Error('Need 2-4 players');
  return {
    kind: KIND,
    seats: colors.slice(),
    teams: null,
    settings: normalizeSettings(settings),
    pos: colors.map(() => 0), // 0 = waiting at the start, 1..100 on the board
    turn: 0,
    turnId: 1,
    phase: 'roll', // roll | pass | over
    dice: null,
    sixes: 0,
    extra: false,
    legal: [],
    finished: [],
    winner: null,
    stats: colors.map(() => ({ rolls: 0, sixes: 0, snakes: 0, ladders: 0, captures: 0 })),
    seq: 0,
    event: null,
    deadline: null,
  };
}

export function roll(state, seat, value) {
  if (state.phase !== 'roll') return fail('Not time to roll');
  if (state.turn !== seat) return fail('Not your turn');
  if (!Number.isInteger(value) || value < 1 || value > 6) return fail('Invalid dice value');
  const s = clone(state);
  const board = BOARDS[s.settings.board];
  s.seq += 1;
  s.dice = value;
  s.deadline = null;
  s.stats[seat].rolls += 1;
  s.sixes = value === 6 ? s.sixes + 1 : 0;
  if (value === 6) s.stats[seat].sixes += 1;

  const from = s.pos[seat];
  let to = from + value;
  if (to > LAST) {
    if (s.settings.exactFinish) {
      s.phase = 'pass';
      s.extra = false;
      s.event = { type: 'stuck', seat, dice: value, from, need: LAST - from, seq: s.seq };
      return { state: s };
    }
    to = LAST;
  }
  let final = to;
  let via = null;
  if (board.ladders[to]) {
    final = board.ladders[to];
    via = 'ladder';
    s.stats[seat].ladders += 1;
  } else if (board.snakes[to]) {
    final = board.snakes[to];
    via = 'snake';
    s.stats[seat].snakes += 1;
  }
  s.pos[seat] = final;
  const won = final === LAST;
  s.extra = !won && value === 6 && s.settings.sixExtra && s.sixes < 3;
  s.event = { type: 'move', seat, dice: value, from, to, final, via, won, extra: s.extra, seq: s.seq };
  if (won) {
    const others = s.seats.map((_, i) => i).filter((i) => i !== seat);
    others.sort((a, b) => s.pos[b] - s.pos[a]);
    s.finished = [seat, ...others];
    s.winner = { seat, seats: [seat] };
    s.phase = 'over';
  } else {
    s.phase = 'pass';
  }
  return { state: s };
}

export function passTurn(state) {
  if (state.phase !== 'pass') return fail('Nothing to pass');
  const s = clone(state);
  s.seq += 1;
  s.phase = 'roll';
  s.dice = null;
  s.turnId += 1;
  const keep = s.extra;
  s.extra = false;
  if (!keep) {
    s.sixes = 0;
    s.turn = (s.turn + 1) % s.seats.length;
  }
  s.event = { type: 'pass', seat: state.turn, seq: s.seq };
  return { state: s };
}

export const move = () => fail('Snakes & Ladders has no token choice');
export const autoMoveToken = () => null;
export const chooseBotMove = () => null;

export function animationMs(e) {
  if (!e) return 0;
  if (e.type === 'stuck') return TIMING.dice;
  if (e.type !== 'move') return 0;
  return TIMING.dice + (e.to - e.from) * TIMING.step + (e.via ? TIMING.slide + 250 : 0);
}
