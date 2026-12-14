import { useState } from 'react';
import { Bot, Check, User } from 'lucide-react';
import { DEFAULT_SETTINGS, colorsForCount } from '@shared/ludo.js';
import { DEFAULT_SETTINGS as SNL_DEFAULTS } from '@shared/snakes.js';
import { GAME_NAMES } from '@shared/games.js';
import { navigate } from '../lib/router.js';
import { request } from '../lib/socket.js';
import { AVATARS, levelInfo, profileStore, savedLocalGame, sessionToken, settingsStore, toast, useStore } from '../lib/store.js';
import { sfx } from '../lib/sound.js';
import { Avatar, Modal, Seg, Toggle } from './ui.jsx';
import { GameRulesForm } from './RulesForm.jsx';

const defaultsFor = (gameType) => (gameType === 'snakes' ? SNL_DEFAULTS : DEFAULT_SETTINGS);

export default function HomeModals({ modal, onClose, gameType = 'ludo' }) {
  if (modal === 'create') return <CreateRoomModal onClose={onClose} gameType={gameType} />;
  if (modal === 'local') return <LocalSetupModal onClose={onClose} gameType={gameType} />;
  if (modal === 'profile') return <ProfileModal onClose={onClose} />;
  if (modal === 'settings') return <SettingsModal onClose={onClose} />;
  return null;
}

function CreateRoomModal({ onClose, gameType }) {
  const profile = useStore(profileStore);
  const [rules, setRules] = useState(() => defaultsFor(gameType));
  const [busy, setBusy] = useState(false);
  const create = async () => {
    sfx.unlock();
    setBusy(true);
    const res = await request('room:create', { token: sessionToken(), profile: { name: profile.name, avatar: profile.avatar }, settings: rules, gameType });
    setBusy(false);
    if (res.error) return toast(`⚠️ ${res.error}`);
    navigate(`/room/${res.roomId}`);
  };
  return (
    <Modal title={`${GAME_NAMES[gameType]} · private room`} onClose={onClose}>
      <p className="text-sm text-muted font-semibold mb-4">You'll get a link to share. Friends join instantly — you can also add bots.</p>
      <GameRulesForm gameType={gameType} value={rules} onChange={setRules} />
      <button className="btn btn-primary w-full mt-5 py-3" onClick={create} disabled={busy}>
        {busy ? 'Creating…' : 'Create room'}
      </button>
    </Modal>
  );
}

function LocalSetupModal({ onClose, gameType }) {
  const profile = useStore(profileStore);
  const [count, setCount] = useState(4);
  const [humans, setHumans] = useState([true, false, false, false]);
  const [rules, setRules] = useState(() => defaultsFor(gameType));
  const colors = colorsForCount(count);
  const start = () => {
    sfx.unlock();
    const botNames = ['Robo Rani', 'Dicey Dan', 'Captain Six', 'Lady Luck', 'Turbo Tiku', 'Pixel Pari'].sort(() => Math.random() - 0.5);
    const free = AVATARS.filter((a) => a !== profile.avatar).sort(() => Math.random() - 0.5);
    let humanNo = 1;
    const players = colors.map((color, i) => {
      const human = humans[i];
      if (i === 0) return { name: profile.name, avatar: profile.avatar, human: true, isMe: true };
      return human ? { name: `Player ${++humanNo}`, avatar: free[i], human: true } : { name: botNames[i], avatar: free[i], human: false };
    });
    savedLocalGame.set({ config: { gameType, players, settings: { ...rules, turnTimer: 0 } }, state: null });
    navigate('/local');
  };
  return (
    <Modal title={`${GAME_NAMES[gameType]} · vs Computer`} onClose={onClose}>
      <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5">Players</div>
      <Seg label="Number of players" value={count} onChange={setCount} options={[2, 3, 4].map((n) => ({ value: n, label: `${n} players` }))} />
      <div className="grid grid-cols-2 gap-2 mt-3">
        {colors.map((c, i) => (
          <button
            key={c}
            type="button"
            disabled={i === 0}
            onClick={() => setHumans((h) => h.map((v, k) => (k === i ? !v : v)))}
            className="flex items-center gap-2 rounded-2xl p-2.5 text-left font-bold text-sm btn-soft"
            style={{ borderColor: `var(--${c})` }}
          >
            <span className={`w-8 h-8 rounded-full grid place-items-center text-white bg-c-${c}`}>{humans[i] ? <User size={16} /> : <Bot size={16} />}</span>
            <span>
              {i === 0 ? 'You' : humans[i] ? 'Human' : 'Computer'}
              <span className="block text-[11px] text-muted capitalize">{c}{i > 0 && ' · tap to switch'}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted mt-2">Switch seats to Human for pass & play on this device.</p>
      <div className="h-px my-4" style={{ background: 'var(--line)' }} />
      <GameRulesForm gameType={gameType} value={rules} onChange={setRules} showTimer={false} playerCount={count} />
      <button className="btn btn-primary w-full mt-5 py-3" onClick={start}>
        Start game
      </button>
    </Modal>
  );
}

function ProfileModal({ onClose }) {
  const profile = useStore(profileStore);
  const [name, setName] = useState(profile.name);
  const lvl = levelInfo(profile.xp);
  const save = (patch) => profileStore.set(patch);
  const s = profile.stats;
  const stats = [
    ['Games', s.games],
    ['Wins', s.wins],
    ['Win rate', s.games ? `${Math.round((s.wins / s.games) * 100)}%` : '–'],
    ['Captures', s.captures],
    ['Sixes', s.sixes],
    ['Best streak', s.bestStreak],
  ];
  return (
    <Modal title="Your profile" onClose={onClose} wide>
      <div className="flex items-center gap-4">
        <Avatar emoji={profile.avatar} size={64} />
        <div className="flex-1">
          <label className="text-xs font-extrabold uppercase tracking-wider text-muted" htmlFor="pname">
            Display name
          </label>
          <input
            id="pname"
            className="input mt-1"
            value={name}
            maxLength={16}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && save({ name: name.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && name.trim() && (save({ name: name.trim() }), toast('Name saved ✨'))}
          />
        </div>
      </div>
      <div className="text-xs font-extrabold uppercase tracking-wider text-muted mt-4 mb-2">Avatar</div>
      <div className="grid grid-cols-8 gap-2">
        {AVATARS.map((a) => (
          <button
            key={a}
            onClick={() => save({ avatar: a })}
            aria-label={`Choose avatar ${a}`}
            className="aspect-square rounded-2xl text-2xl grid place-items-center transition-transform hover:scale-110"
            style={{ background: a === profile.avatar ? 'color-mix(in srgb, var(--accent) 25%, transparent)' : 'color-mix(in srgb, var(--text) 5%, transparent)', outline: a === profile.avatar ? '2px solid var(--accent)' : 'none' }}
          >
            {a}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-3 mt-5">
        <div className="font-display text-lg font-semibold">Level {lvl.level}</div>
        <div className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ background: 'color-mix(in srgb, var(--text) 10%, transparent)' }}>
          <div className="h-full rounded-full" style={{ width: `${Math.round(lvl.progress * 100)}%`, background: 'linear-gradient(90deg,var(--accent),var(--accent2))' }} />
        </div>
        <div className="text-xs font-bold text-muted">{profile.xp} XP</div>
      </div>
      <div className="grid grid-cols-3 gap-2 mt-3">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-2xl py-2.5 text-center" style={{ background: 'color-mix(in srgb, var(--text) 5%, transparent)' }}>
            <div className="font-display text-xl font-semibold">{v}</div>
            <div className="text-[11px] text-muted font-bold uppercase">{k}</div>
          </div>
        ))}
      </div>

      <div className="text-xs font-extrabold uppercase tracking-wider text-muted mt-5 mb-2">Match history</div>
      {profile.history.length === 0 ? (
        <p className="text-sm text-muted">No matches yet — go roll some dice! 🎲</p>
      ) : (
        <ul className="space-y-1.5">
          {profile.history.map((h) => (
            <li key={h.at} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm" style={{ background: 'color-mix(in srgb, var(--text) 4%, transparent)' }}>
              <span className="text-lg">{['🥇', '🥈', '🥉', '4️⃣'][h.place - 1] || '🎲'}</span>
              <span className="flex-1 font-bold truncate">
                {h.won ? 'Victory' : `${ordinal(h.place)} place`} · <span className="text-muted capitalize">{h.mode}</span>
                <span className="block text-xs text-muted font-semibold truncate">vs {h.players.join(', ')}</span>
              </span>
              <span className="text-xs text-muted whitespace-nowrap">
                {h.online ? '🌐' : '🤖'} {new Date(h.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

const ordinal = (n) => ['1st', '2nd', '3rd', '4th'][n - 1] || `${n}th`;

const BOARD_THEMES = [
  { id: 'classic', label: 'Classic', colors: ['#f0485a', '#1fb67a', '#f7b52c', '#3d7bf5'], bg: '#fffdf9' },
  { id: 'candy', label: 'Candy', colors: ['#ff6f91', '#4fd1a5', '#ffcf5c', '#7c9cff'], bg: '#fff4fa' },
  { id: 'midnight', label: 'Midnight', colors: ['#ff4d6d', '#2ee6a6', '#ffd23f', '#4cc9f0'], bg: '#191636' },
  { id: 'forest', label: 'Forest', colors: ['#d9534f', '#3e9152', '#e2a72e', '#2f73b5'], bg: '#f5f0de' },
];

export function SettingsModal({ onClose }) {
  const settings = useStore(settingsStore);
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5">Appearance</div>
      <Seg label="Theme" value={settings.theme} onChange={(theme) => settingsStore.set({ theme })} options={[{ value: 'light', label: '☀️ Light' }, { value: 'dark', label: '🌙 Dark' }]} />
      <div className="text-xs font-extrabold uppercase tracking-wider text-muted mt-4 mb-2">Board theme</div>
      <div className="grid grid-cols-4 gap-2">
        {BOARD_THEMES.map((t) => (
          <button key={t.id} onClick={() => settingsStore.set({ board: t.id })} className="rounded-2xl p-2 text-xs font-bold flex flex-col items-center gap-1.5 btn-soft relative" aria-pressed={settings.board === t.id} style={{ outline: settings.board === t.id ? '2px solid var(--accent)' : 'none' }}>
            <span className="w-full aspect-square rounded-xl grid grid-cols-2 gap-1 p-1.5" style={{ background: t.bg, border: '1px solid var(--line)' }}>
              {t.colors.map((c) => (
                <span key={c} className="rounded-md" style={{ background: c }} />
              ))}
            </span>
            {t.label}
            {settings.board === t.id && <Check size={14} className="absolute top-1 right-1 text-white bg-violet-500 rounded-full p-0.5" />}
          </button>
        ))}
      </div>
      <div className="text-xs font-extrabold uppercase tracking-wider text-muted mt-4">Game</div>
      <Toggle label="Sound effects" hint="Dice, moves, captures and wins" checked={settings.sound} onChange={(sound) => settingsStore.set({ sound })} />
      <Toggle label="Vibration" hint="On supported phones" checked={settings.haptics} onChange={(haptics) => settingsStore.set({ haptics })} />
    </Modal>
  );
}
