import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Volume2, VolumeX } from 'lucide-react';
import { colorsForCount } from '@shared/ludo.js';
import { GameController } from '@shared/controller.js';
import { engineFor, GAME_NAMES } from '@shared/games.js';
import { navigate } from '../lib/router.js';
import { savedLocalGame, settingsStore, useStore } from '../lib/store.js';
import GameView from './GameView.jsx';
import { summaryFor } from './RulesForm.jsx';

const rollDie = () => {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return (b[0] % 6) + 1;
};

export default function LocalGame() {
  const saved = useMemo(() => savedLocalGame.get(), []);
  const settings = useStore(settingsStore);
  const [game, setGame] = useState(saved?.state || null);
  const [round, setRound] = useState(0);
  const ctrl = useRef(null);
  const initial = useRef(saved?.state && saved.state.phase !== 'over' ? saved.state : null);

  useEffect(() => {
    if (!saved?.config) navigate('/', { replace: true });
  }, [saved]);

  useEffect(() => {
    if (!saved?.config) return;
    const { players, settings: rules } = saved.config;
    const c = new GameController({
      engine: engineFor(saved.config.gameType),
      state: initial.current ? JSON.parse(JSON.stringify(initial.current)) : undefined,
      colors: colorsForCount(players.length),
      settings: rules,
      rollDie,
      getMode: (seat) => (players[seat].human ? 'human' : 'bot'),
      onChange: (s) => {
        setGame(s);
        savedLocalGame.set({ config: saved.config, state: s });
      },
    });
    ctrl.current = c;
    c.start();
    return () => c.destroy();
  }, [saved, round]);

  const onRoll = useCallback((seat) => ctrl.current?.roll(seat), []);
  const onMove = useCallback((seat, token) => ctrl.current?.move(seat, token), []);

  const players = useMemo(
    () => (saved?.config?.players || []).map((p) => ({ name: p.name, avatar: p.avatar, isBot: !p.human, connected: true, isMe: !!p.isMe })),
    [saved],
  );
  const controlled = useMemo(() => players.map((p, i) => (p.isBot ? -1 : i)).filter((i) => i >= 0), [players]);

  if (!saved?.config || !game) return null;

  const rematch = () => {
    initial.current = null;
    setRound((r) => r + 1);
  };
  const home = () => navigate('/');
  const gameType = saved.config.gameType || 'ludo';
  const preset = gameType === 'snakes' ? (game.settings.board === 'wild' ? 'Wild' : 'Classic') : game.settings.preset;

  const topBar = (
    <header className="flex items-center justify-between gap-2 px-3 sm:px-4 py-3">
      <button className="icon-btn" onClick={home} aria-label="Back to home (game is saved)">
        <ArrowLeft size={18} />
      </button>
      <div className="text-center min-w-0">
        <div className="font-display font-semibold">{GAME_NAMES[gameType]} · {controlled.length > 1 ? 'Pass & Play' : 'vs Computer'}</div>
        <div className="text-[11px] text-muted font-bold truncate">{summaryFor(gameType, game.settings).join(' · ')}</div>
      </div>
      <button className="icon-btn" onClick={() => settingsStore.set({ sound: !settings.sound })} aria-label={settings.sound ? 'Mute sounds' : 'Unmute sounds'}>
        {settings.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    </header>
  );

  return (
    <GameView
      key={round}
      gameKey={round}
      game={game}
      players={players}
      controlled={controlled}
      onRoll={onRoll}
      onMove={onMove}
      topBar={topBar}
      modeLabel={gameType === 'snakes' ? `Snakes · ${preset}` : preset}
      online={false}
      end={{ onRematch: rematch, onHome: () => (savedLocalGame.clear(), home()) }}
    />
  );
}
