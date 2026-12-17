import { lazy, Suspense, useEffect, useState } from 'react';
import { Bot, Gift, Globe, LogIn, Moon, Play, RotateCcw, Settings, Sun, Users, Volume2, VolumeX } from 'lucide-react';
import { navigate } from '../lib/router.js';
import { getSocket, request } from '../lib/socket.js';
import { claimDaily, dailyAvailable, lastRoom, levelInfo, profileStore, savedLocalGame, sessionToken, adoptToken, settingsStore, toast, useStore } from '../lib/store.js';
import { sfx } from '../lib/sound.js';
import { Avatar, Logo } from './ui.jsx';

const HomeModals = lazy(() => import('./HomeModals.jsx'));
const SnakesBoardSvg = lazy(() => import('./SnakesBoard.jsx').then((m) => ({ default: m.SnakesBoardSvg })));

const GAMES = [
  { id: 'ludo', name: 'Ludo', emoji: '🎲', tag: 'Race 4 tokens home, bonk rivals' },
  { id: 'snakes', name: 'Snakes & Ladders', emoji: '🐍', tag: 'Climb to 100, dodge the noodles' },
];

// How long to show "Connecting…" before calling the server offline (a sleeping free host needs time to wake).
const OFFLINE_AFTER_MS = 15000;

function useOnlineCount() {
  const [count, setCount] = useState(null);
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  useEffect(() => {
    let socket;
    let timer;
    let active = true;
    const onOnline = (n) => setCount(n);
    const onConn = () => {
      clearTimeout(timer);
      setStatus('online');
    };
    const onDisc = () => {
      clearTimeout(timer);
      setStatus('connecting');
      timer = setTimeout(() => setStatus('offline'), OFFLINE_AFTER_MS);
    };
    onDisc();
    getSocket().then((s) => {
      if (!active) return;
      socket = s;
      if (s.connected) onConn();
      s.on('online', onOnline);
      s.on('connect', onConn);
      s.on('disconnect', onDisc);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      socket?.off('online', onOnline);
      socket?.off('connect', onConn);
      socket?.off('disconnect', onDisc);
    };
  }, []);
  return { count, status };
}

export function parseRoomCode(input) {
  const s = String(input || '').trim();
  const m = s.match(/room\/([A-Za-z0-9]{4,10})/) || s.match(/^([A-Za-z0-9]{4,10})$/);
  return m ? m[1].toUpperCase() : null;
}

function ActionCard({ icon: Icon, title, text, onClick, gradient, busy }) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className="group relative overflow-hidden rounded-3xl p-4 sm:p-5 text-left text-white transition-transform hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-70"
      style={{ background: gradient, boxShadow: '0 16px 30px -16px rgba(60,30,140,.6)' }}
    >
      <div className="absolute -right-6 -bottom-8 w-32 h-32 rounded-full bg-white/10 transition-transform group-hover:scale-110" />
      <div className="absolute right-8 -top-10 w-20 h-20 rounded-full bg-white/10" />
      <div className="w-11 h-11 rounded-2xl bg-white/20 grid place-items-center mb-3 sm:mb-6">
        <Icon size={22} />
      </div>
      <div className="font-display text-xl font-semibold">{busy ? 'Connecting…' : title}</div>
      <div className="text-sm text-white/85 font-semibold">{text}</div>
    </button>
  );
}

export default function Home() {
  const profile = useStore(profileStore);
  const settings = useStore(settingsStore);
  const { count, status } = useOnlineCount();
  const connected = status === 'online';
  const connecting = status === 'connecting';
  const dotClass = connected ? 'bg-emerald-500 animate-pulse' : connecting ? 'bg-amber-400 animate-pulse' : 'bg-zinc-400';
  const [modal, setModal] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(null);
  const lvl = levelInfo(profile.xp);
  const saved = savedLocalGame.get();
  const recent = lastRoom.get();
  const daily = dailyAvailable(profile);
  const gameType = settings.game === 'snakes' ? 'snakes' : 'ludo';

  const quickMatch = async () => {
    sfx.unlock();
    setBusy('online');
    const res = await request('match:quick', { token: sessionToken(), gameType, profile: { name: profile.name, avatar: profile.avatar } });
    setBusy(null);
    if (res.error) return toast(`⚠️ ${res.error}`);
    navigate(`/room/${res.roomId}`);
  };

  const join = (e) => {
    e.preventDefault();
    const id = parseRoomCode(code);
    if (!id) return toast('Enter a room code like ABC123 or paste an invite link');
    navigate(`/room/${id}`);
  };

  const rejoin = () => {
    adoptToken(recent.token);
    navigate(`/room/${recent.id}`);
  };

  const onDaily = () => {
    const r = claimDaily();
    if (r) {
      sfx.home();
      toast(`🎁 +${r.reward} XP · ${r.streak}-day streak 🔥`);
    }
  };

  const toggleTheme = () => settingsStore.set({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  const winRate = profile.stats.games ? Math.round((profile.stats.wins / profile.stats.games) * 100) : 0;

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="flex items-center justify-between gap-2 px-4 sm:px-8 pt-4">
        <Logo />
        <div className="flex items-center gap-2">
          <span className="chip hidden sm:inline-flex whitespace-nowrap" title={connected ? 'Players online now' : connecting ? 'Connecting to the game server' : 'Offline — play vs computer still works'}>
            <span className={`w-2 h-2 rounded-full ${dotClass}`} />
            {connected ? `${count ?? '…'} online` : connecting ? 'connecting…' : 'offline'}
          </span>
          {daily && (
            <button className="icon-btn" onClick={onDaily} aria-label="Claim daily reward" title="Daily reward">
              <Gift size={18} className="text-pink-500" />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-pink-500" />
            </button>
          )}
          <button className="icon-btn !hidden sm:!inline-flex" onClick={() => settingsStore.set({ sound: !settings.sound })} aria-label={settings.sound ? 'Mute sounds' : 'Unmute sounds'}>
            {settings.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button className="icon-btn !hidden sm:!inline-flex" onClick={toggleTheme} aria-label="Toggle dark mode">
            {settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="icon-btn" onClick={() => setModal('settings')} aria-label="Settings">
            <Settings size={18} />
          </button>
          <button className="flex items-center gap-2 rounded-2xl pl-1 pr-3 py-1 btn-soft" onClick={() => setModal('profile')} aria-label="Profile">
            <Avatar emoji={profile.avatar} size={32} />
            <span className="hidden sm:block text-left leading-tight">
              <span className="block text-sm font-extrabold max-w-28 truncate">{profile.name}</span>
              <span className="block text-[11px] text-muted font-bold">Level {lvl.level}</span>
            </span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10">
        <section className="grid lg:grid-cols-[1.1fr_1fr] gap-8 items-center">
          <div>
            <span className="chip sm:hidden mb-3">
              <span className={`w-2 h-2 rounded-full ${dotClass}`} />
              {connected ? `${count ?? '…'} players online` : connecting ? 'connecting…' : 'offline'}
            </span>
            <h1 className="font-display text-4xl sm:text-6xl font-semibold leading-[1.05] tracking-tight">
              Roll. Race.
              <br />
              <span className="font-classy italic font-semibold text-gold pr-2">Rule</span>
              <span className="bg-gradient-to-r from-violet-500 via-fuchsia-500 to-pink-500 bg-clip-text text-transparent">the board.</span>
            </h1>
            <p className="mt-4 text-muted font-semibold text-base sm:text-lg max-w-md">
              Ludo and Snakes & Ladders with your friends — share a link, chat, talk, trash-talk, and play in seconds. No sign-up needed.
            </p>
            <div className="mt-5 flex flex-wrap gap-2 text-sm">
              <span className="chip">🔗 Invite links</span>
              <span className="chip">🎙 Voice chat</span>
              <span className="chip">🤖 Smart bots</span>
              <span className="chip">👀 Spectate</span>
            </div>
          </div>
          <HeroBoard gameType={gameType} />
        </section>

        <section className="mt-10" aria-label="Choose a game">
          <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-2">Pick your game</div>
          <div role="radiogroup" aria-label="Game" className="grid grid-cols-2 gap-3 sm:max-w-xl">
            {GAMES.map((g) => (
              <button
                key={g.id}
                role="radio"
                aria-checked={gameType === g.id}
                onClick={() => (sfx.blip(), settingsStore.set({ game: g.id }))}
                className={`game-pick clay-soft rounded-3xl p-3 sm:p-4 flex items-center gap-3 text-left ${gameType === g.id ? 'is-on' : ''}`}
              >
                <span className="text-3xl sm:text-4xl" aria-hidden="true">
                  {g.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block font-display font-semibold text-base sm:text-lg leading-tight">{g.name}</span>
                  <span className="block text-[11px] sm:text-xs text-muted font-bold">{g.tag}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="grid sm:grid-cols-3 gap-4 mt-4">
          <ActionCard icon={Globe} title="Play Online" text={connected ? 'Quick match with players — bots fill empty seats' : connecting ? 'Connecting to the server…' : 'Server offline right now'} onClick={quickMatch} busy={busy === 'online'} gradient="linear-gradient(135deg,#7c5cff,#5b8cff)" />
          <ActionCard icon={Users} title="Play with Friends" text="Create a private room & share the link" onClick={() => setModal('create')} gradient="linear-gradient(135deg,#ec4899,#f97366)" />
          <ActionCard icon={Bot} title="Play vs Computer" text="Offline vs bots, or pass & play" onClick={() => setModal('local')} gradient="linear-gradient(135deg,#10b981,#14b8a6)" />
        </section>

        <section className="grid md:grid-cols-2 gap-4 mt-4">
          <form onSubmit={join} className="glass rounded-3xl p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2 font-display text-lg font-semibold">
              <LogIn size={18} /> Join a room
            </div>
            <div className="flex gap-2">
              <input className="input uppercase placeholder:normal-case" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Room code or invite link" aria-label="Room code or invite link" maxLength={200} />
              <button className="btn btn-primary" type="submit">
                Join
              </button>
            </div>
            <button type="button" className="text-sm font-bold text-left text-muted hover:underline" onClick={() => setModal('create')}>
              …or create a new room
            </button>
          </form>

          <div className="glass rounded-3xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="font-display text-lg font-semibold">Your progress</div>
              <button className="text-sm font-bold text-muted hover:underline" onClick={() => setModal('profile')}>
                View profile
              </button>
            </div>
            <div className="flex items-center gap-3">
              <div className="font-display text-3xl font-semibold w-12 h-12 rounded-2xl grid place-items-center text-white" style={{ background: 'linear-gradient(135deg,var(--accent),var(--accent2))' }}>
                {lvl.level}
              </div>
              <div className="flex-1">
                <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'color-mix(in srgb, var(--text) 10%, transparent)' }}>
                  <div className="h-full rounded-full" style={{ width: `${Math.round(lvl.progress * 100)}%`, background: 'linear-gradient(90deg,var(--accent),var(--accent2))' }} />
                </div>
                <div className="text-xs text-muted font-bold mt-1">{lvl.toNext} XP to level {lvl.level + 1}</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['Games', profile.stats.games],
                ['Wins', profile.stats.wins],
                ['Win rate', `${winRate}%`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl py-2" style={{ background: 'color-mix(in srgb, var(--text) 5%, transparent)' }}>
                  <div className="font-display text-xl font-semibold">{v}</div>
                  <div className="text-[11px] text-muted font-bold uppercase">{k}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {(saved || recent) && (
          <section className="flex flex-wrap gap-3 mt-4">
            {saved && saved.state?.phase !== 'over' && (
              <button className="btn btn-soft" onClick={() => navigate('/local')}>
                <Play size={16} /> Resume game vs computer
              </button>
            )}
            {recent && (
              <button className="btn btn-soft" onClick={rejoin}>
                <RotateCcw size={16} /> Rejoin room {recent.id}
              </button>
            )}
          </section>
        )}
      </main>

      <footer className="py-6 text-center text-xs tracking-wide text-muted">
        <span className="opacity-80">Developed by</span> <span className="font-extrabold" style={{ color: 'var(--text)' }}>Moucham</span>
      </footer>

      {modal && (
        <Suspense fallback={null}>
          <HomeModals modal={modal} gameType={gameType} onClose={() => setModal(null)} />
        </Suspense>
      )}
    </div>
  );
}

function HeroBoard({ gameType }) {
  const cells = ['red', 'green', 'blue', 'yellow'];
  if (gameType === 'snakes')
    return (
      <div className="relative mx-auto w-64 sm:w-80 aspect-square hidden sm:block" aria-hidden="true">
        <div className="absolute inset-0 rounded-[2.5rem] rotate-6 opacity-60" style={{ background: 'linear-gradient(135deg,#22c55e,var(--accent))', filter: 'blur(30px)' }} />
        <div className="relative w-full h-full rounded-[2.5rem] p-3 rotate-2 pop-in" style={{ background: 'var(--board)', boxShadow: '0 0 0 6px var(--board-edge), 0 30px 60px -25px rgba(40,20,100,.6)' }}>
          <div className="relative w-full h-full">
            <Suspense fallback={null}>
              <div className="absolute inset-0 [&>svg]:w-full [&>svg]:h-full">
                <SnakesBoardSvg />
              </div>
            </Suspense>
          </div>
        </div>
      </div>
    );
  return (
    <div className="relative mx-auto w-64 sm:w-80 aspect-square hidden sm:block" aria-hidden="true">
      <div className="absolute inset-0 rounded-[2.5rem] rotate-6 opacity-60" style={{ background: 'linear-gradient(135deg,var(--accent),var(--accent2))', filter: 'blur(30px)' }} />
      <div className="relative w-full h-full rounded-[2.5rem] p-4 grid grid-cols-2 gap-3 -rotate-3" style={{ background: 'var(--board)', boxShadow: '0 0 0 6px var(--board-edge), 0 30px 60px -25px rgba(40,20,100,.6)' }}>
        {cells.map((c) => (
          <div key={c} className={`bg-c-${c} rounded-3xl grid place-items-center`}>
            <div className="w-3/5 aspect-square rounded-2xl bg-white/90 grid grid-cols-2 gap-1.5 p-2">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`bg-c-${c} rounded-full shadow-inner`} />
              ))}
            </div>
          </div>
        ))}
        <div className="absolute inset-0 grid place-items-center">
          <div className="dice-logo w-16 h-16 rounded-2xl bg-white shadow-xl grid grid-cols-3 grid-rows-3 p-2.5 gap-0.5">
            {[0, 2, 4, 6, 8].map((i) => (
              <span key={i} className="rounded-full bg-zinc-800 m-[2px]" style={{ gridColumn: (i % 3) + 1, gridRow: Math.floor(i / 3) + 1 }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
