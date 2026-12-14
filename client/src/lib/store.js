import { useSyncExternalStore } from 'react';

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or disabled */
  }
};

function createStore(key, defaults) {
  let state = { ...defaults, ...(read(key) || {}) };
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      write(key, state);
      subs.forEach((f) => f());
    },
    subscribe(f) {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

export const AVATARS = ['🦊', '🐼', '🐯', '🐸', '🐵', '🦄', '🐙', '🐨', '🐰', '🐻', '🐧', '🦁', '🐲', '🐱', '🐶', '🦉'];
const ADJ = ['Lucky', 'Speedy', 'Sneaky', 'Jolly', 'Brave', 'Cosmic', 'Mighty', 'Fuzzy', 'Zesty', 'Witty'];
const NOUN = ['Llama', 'Panda', 'Tiger', 'Otter', 'Falcon', 'Mango', 'Comet', 'Pickle', 'Koala', 'Rocket'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export const profileStore = createStore('ludo.profile', {
  name: `${pick(ADJ)} ${pick(NOUN)}`,
  avatar: pick(AVATARS),
  xp: 0,
  stats: { games: 0, wins: 0, captures: 0, sixes: 0, streak: 0, bestStreak: 0 },
  history: [],
  daily: { last: null, streak: 0 },
});
// persist generated defaults on first visit
if (!read('ludo.profile')) profileStore.set({});

const prefersDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
export const settingsStore = createStore('ludo.settings', {
  theme: prefersDark ? 'dark' : 'light',
  board: 'classic',
  game: 'ludo',
  sound: true,
  haptics: true,
});

export function useStore(store) {
  return useSyncExternalStore(store.subscribe, store.get);
}

// ---------------------------------------------------------------- session identity

const randomToken = () => {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};

/** Per-tab identity: survives reloads (reconnect) but lets several tabs be different players. */
export function sessionToken() {
  let t = sessionStorage.getItem('ludo.token');
  if (!t) {
    t = randomToken();
    sessionStorage.setItem('ludo.token', t);
  }
  return t;
}

export function adoptToken(token) {
  if (token) sessionStorage.setItem('ludo.token', token);
}

export const lastRoom = {
  get: () => {
    const r = read('ludo.lastRoom');
    return r && Date.now() - r.at < 2 * 60 * 60 * 1000 ? r : null;
  },
  set: (id) => write('ludo.lastRoom', { id, token: sessionToken(), at: Date.now() }),
  clear: () => write('ludo.lastRoom', null),
};

export const savedLocalGame = {
  get: () => read('ludo.localGame'),
  set: (v) => write('ludo.localGame', v),
  clear: () => write('ludo.localGame', null),
};

// ---------------------------------------------------------------- progression

export const xpForLevel = (lvl) => 60 * (lvl - 1) ** 2;
export function levelInfo(xp) {
  const level = Math.floor(Math.sqrt(xp / 60)) + 1;
  const cur = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, progress: (xp - cur) / (next - cur), toNext: next - xp };
}

/** Records the result of a finished match for the local player. Returns xp gained. */
export function recordMatch({ place, won, players, mode, captures, sixes, online }) {
  let gained = 15 + captures * 5 + (won ? 50 : place === 2 ? 20 : 0);
  profileStore.set((p) => {
    const streak = won ? p.stats.streak + 1 : 0;
    return {
      xp: p.xp + gained,
      stats: {
        games: p.stats.games + 1,
        wins: p.stats.wins + (won ? 1 : 0),
        captures: p.stats.captures + captures,
        sixes: p.stats.sixes + sixes,
        streak,
        bestStreak: Math.max(p.stats.bestStreak, streak),
      },
      history: [{ at: Date.now(), place, won, players, mode, online }, ...p.history].slice(0, 15),
    };
  });
  return gained;
}

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
export function dailyAvailable(p) {
  return p.daily?.last !== dayKey();
}
export function claimDaily() {
  const p = profileStore.get();
  if (!dailyAvailable(p)) return null;
  const yesterday = dayKey(new Date(Date.now() - 86400000));
  const streak = p.daily?.last === yesterday ? (p.daily.streak || 0) + 1 : 1;
  const reward = 30 + Math.min(streak, 7) * 10;
  profileStore.set({ xp: p.xp + reward, daily: { last: dayKey(), streak } });
  return { reward, streak };
}

// ---------------------------------------------------------------- toasts

const toastSubs = new Set();
let toasts = [];
export const toastStore = {
  get: () => toasts,
  subscribe: (f) => {
    toastSubs.add(f);
    return () => toastSubs.delete(f);
  },
};
export function toast(text, ms = 2600) {
  const id = Math.random().toString(36).slice(2);
  toasts = [...toasts, { id, text }];
  toastSubs.forEach((f) => f());
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    toastSubs.forEach((f) => f());
  }, ms);
}
