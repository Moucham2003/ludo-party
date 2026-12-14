import { useMemo } from 'react';
import { Home, LayoutGrid, RotateCcw, X } from 'lucide-react';
import { Avatar } from './ui.jsx';
import { ordinal } from '../lib/format.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const WIN = {
  emoji: ['🏆', '🤩', '😎', '🥳', '👑'],
  title: ['You win!', 'Victory!', 'Champion!', 'Flawless!'],
  line: ['Absolute legend 👑', 'Dice whisperer 🎲✨', 'Unstoppable 🚀', 'Bow down, everyone 🙇', 'Too easy 😎', 'Main character energy 💅'],
  rain: ['🎉', '✨', '👑', '🥳', '🏆', '💫'],
};
const LOSE = {
  emoji: ['😭', '🫠', '🤡', '💀', '🥲', '😵‍💫'],
  title: ['So close!', 'Oof.', 'Not today…', 'Plot twist 🫢'],
  line: ['The dice hate you, it’s official 🎲💔', 'Skill issue? Nah, luck issue 🍀', 'Revenge arc starts now 😤', 'At least you looked cool doing it 🕶️', 'Blame the dice, not the player 🙃'],
  snakesLine: ['Snake food, honestly 🐍🍽️', 'Those noodles were personal 🐍', 'Ladders? Never heard of them 🪜❓'],
  rain: ['😭', '💧', '🫠', '🤡', '🥔', '💔'],
};
const PLACE = ['🥇', '🥈', '🥉', '🥔'];
const CONFETTI = ['#f0485a', '#1fb67a', '#f7b52c', '#3d7bf5', '#a855f7', '#ec4899'];

function Rain({ emojis, confetti }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: confetti ? 60 : 26 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 1.4,
        dur: 2.6 + Math.random() * 2.2,
        dx: `${(Math.random() - 0.5) * 160}px`,
        rot: `${(Math.random() - 0.5) * 720}deg`,
        emoji: i % 3 === 0 || !confetti ? emojis[i % emojis.length] : null,
        color: CONFETTI[i % CONFETTI.length],
      })),
    [emojis, confetti],
  );
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      {pieces.map((p, i) =>
        p.emoji ? (
          <span key={i} className="confetti !bg-transparent !w-auto !h-auto text-2xl" style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, '--dx': p.dx, '--rot': p.rot }}>
            {p.emoji}
          </span>
        ) : (
          <span key={i} className="confetti" style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, '--dx': p.dx, '--rot': p.rot }} />
        ),
      )}
    </div>
  );
}

function StatChips({ game, seat }) {
  const st = game.stats[seat];
  const chips =
    game.kind === 'snakes'
      ? [
          ['🪜', st.ladders, 'ladders climbed'],
          ['🐍', st.snakes, 'snake bites'],
          ['🎲', st.sixes, 'sixes'],
        ]
      : [
          ['⚔️', st.captures, 'captures'],
          ['💀', st.captured, 'times captured'],
          ['🎲', st.sixes, 'sixes'],
        ];
  return (
    <span className="flex gap-1.5 text-[11px] font-extrabold text-muted">
      {chips.map(([e, v, label]) => (
        <span key={label} title={label} aria-label={`${v} ${label}`} className="rounded-full px-1.5 py-0.5" style={{ background: 'color-mix(in srgb, var(--text) 7%, transparent)' }}>
          {e} {v}
        </span>
      ))}
    </span>
  );
}

/** end: { onRematch?, onLobby?, onHome, waiting? } */
export default function WinnerOverlay({ game, players, end, onClose }) {
  const winners = game.winner?.seats || [];
  const mySeat = players.findIndex((p) => p?.isMe);
  const meWon = winners.includes(mySeat);
  const iLost = mySeat >= 0 && !meWon;
  const mood = iLost ? LOSE : WIN;
  const copy = useMemo(
    () => ({
      emoji: pick(mood.emoji),
      title: pick(mood.title),
      line: iLost && game.kind === 'snakes' && Math.random() < 0.5 ? pick(LOSE.snakesLine) : pick(mood.line),
    }),
    [mood, iLost, game.kind],
  );
  const winnerNames = winners.map((s) => players[s]?.name).join(' & ');
  const title = meWon ? copy.title : mySeat < 0 ? `${winnerNames} wins!` : copy.title;
  const sub = meWon || mySeat < 0 ? copy.line : `${winnerNames} took the crown. ${copy.line}`;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4 bg-black/50 fade-in" role="dialog" aria-modal="true" aria-label={title}>
      <Rain emojis={mood.rain} confetti={!iLost} />
      <div className="pop-in relative w-full max-w-sm rounded-[28px] p-6 text-center clay" style={{ background: 'var(--surface-strong)' }}>
        <button className="icon-btn absolute top-3 right-3" onClick={onClose} aria-label="Close and view the board">
          <X size={18} />
        </button>
        <div className={`text-7xl leading-none ${iLost ? 'wobble' : 'crown-bounce'}`} aria-hidden="true">
          {copy.emoji}
        </div>
        <div className="flex justify-center -space-x-3 mt-3">
          {winners.map((s) => (
            <div key={s} className="relative">
              <Avatar emoji={players[s]?.avatar} color={game.seats[s]} size={56} />
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 text-xl" aria-hidden="true">
                👑
              </span>
            </div>
          ))}
        </div>
        <h2 className="font-display text-3xl font-semibold mt-3">
          {title}
          {meWon && <span className="font-classy italic text-gold"> bravo.</span>}
        </h2>
        <p className="text-muted font-bold text-sm mt-1">{sub}</p>
        <ol className="mt-4 space-y-1.5 text-left">
          {game.finished.map((seat, i) => {
            const p = players[seat];
            const place = game.teams ? (winners.includes(seat) ? 1 : 2) : i + 1;
            const last = !game.teams && place === game.finished.length && place > 1;
            return (
              <li key={seat} className="flex items-center gap-2.5 rounded-2xl px-3 py-2" style={{ background: seat === mySeat ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : 'color-mix(in srgb, var(--text) 5%, transparent)' }}>
                <span className="text-xl w-7" title={last ? 'Last place — certified potato' : ordinal(place)} aria-label={ordinal(place)}>
                  {last ? '🥔' : PLACE[place - 1]}
                </span>
                <Avatar emoji={p?.avatar} color={game.seats[seat]} size={30} />
                <span className="flex-1 min-w-0">
                  <span className="block font-extrabold truncate text-sm">
                    {p?.name}
                    {seat === mySeat && <span className="text-muted font-bold"> (you)</span>}
                  </span>
                  <StatChips game={game} seat={seat} />
                </span>
                <span className="text-xs text-muted font-extrabold">{ordinal(place)}</span>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-col gap-2 mt-5">
          {end.onRematch && (
            <button className="btn btn-primary py-3" onClick={end.onRematch}>
              <RotateCcw size={18} /> {iLost ? 'Revenge match' : 'Rematch'}
            </button>
          )}
          {end.waiting && <div className="text-sm font-bold text-muted py-2">{end.waiting}</div>}
          <div className="flex gap-2">
            {end.onLobby && (
              <button className="btn btn-soft flex-1" onClick={end.onLobby}>
                <LayoutGrid size={16} /> Lobby
              </button>
            )}
            <button className="btn btn-soft flex-1" onClick={end.onHome}>
              <Home size={16} /> Home
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
