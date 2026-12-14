import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Crown, Mic, MicOff, WifiOff } from 'lucide-react';
import { HOME } from '@shared/ludo.js';
import { TIMING as SNL, animationMs as snlAnimMs } from '@shared/snakes.js';
import Board, { STEP_MS } from './Board.jsx';
import Dice from './Dice.jsx';
import { Avatar } from './ui.jsx';
import { sfx, vibrate } from '../lib/sound.js';
import { recordMatch } from '../lib/store.js';
import { ordinal, QUICK_REACTIONS } from '../lib/format.js';

const WinnerOverlay = lazy(() => import('./WinnerOverlay.jsx'));
const SnakesBoard = lazy(() => import('./SnakesBoard.jsx'));

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const CAPTURE_LINES = ['{a} sent {b} packing! 💥', 'Bonk! {b} goes back home 🏠', '{a} shows no mercy 😈', 'Oops {b}… back to base 🫠', '{a} said “excuse me” 💅'];
const SIX_LINES = ['🔥', '⚡', '🎯', '💪'];
const SNAKE_LINES = ['Hiss! 🐍 {a} slides from {to} to {final}', '{a} got snek’d 🐍💀', 'Down the noodle you go, {a} 🍜', 'Nope rope! {a} drops to {final} 🐍', '{a} trusted the wrong snake 🫠'];
const LADDER_LINES = ['{a} climbs to {final}! 🪜🚀', 'Stairway to {final}, {a} 🎸', '{a} is moving up in the world 📈', 'Elevator for {a}! Going up ⬆️'];
const fill = (line, vars) => line.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

const PlayerCard = memo(function PlayerCard({ seat, player, game, controlled, diceVal, diceKey, onRoll, reaction, voice, timeOffset, mirror }) {
  if (!player) return <div aria-hidden="true" />;
  const color = game.seats[seat];
  const active = game.phase !== 'over' && game.turn === seat;
  const canRoll = active && controlled && game.phase === 'roll';
  const snakes = game.kind === 'snakes';
  const home = snakes ? 0 : game.tokens[seat].filter((p) => p === HOME).length;
  const place = game.finished.indexOf(seat) + 1;
  const isTeamOver = game.phase === 'over';
  let status = '';
  if (place && (!isTeamOver || game.winner?.seats.includes(seat))) status = `Finished ${ordinal(place)} 🏁`;
  else if (active) {
    if (controlled) status = game.phase === 'roll' ? 'Your turn — roll!' : game.phase === 'move' ? 'Pick a token' : snakes ? 'Wheee…' : 'No move…';
    else if (player.left) status = 'Left · bot playing';
    else if (!player.connected) status = 'Reconnecting… auto-play';
    else if (player.isBot) status = 'Thinking…';
    else status = game.phase === 'roll' ? 'Rolling…' : 'Moving…';
  } else if (player.left) status = 'Left the game';
  else if (!player.connected) status = 'Disconnected';
  const remaining = game.deadline && active ? game.deadline - (Date.now() + timeOffset) : 0;
  const teamTag = game.teams ? `Team ${game.teams[seat] === 0 ? 'A' : 'B'}` : null;

  return (
    <div
      className={`relative glass rounded-2xl p-2 flex items-center gap-2 min-w-0 transition-all ${mirror ? 'flex-row-reverse text-right' : ''} ${active ? 'turn-pulse' : 'opacity-90'}`}
      style={{ '--pc': `var(--${color})`, borderColor: active ? `var(--${color})` : undefined }}
    >
      <div className="relative">
        <Avatar emoji={player.avatar} color={color} size={38} speaking={voice?.speaking} />
        {player.isMe && <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 text-[9px] leading-none px-1.5 py-0.5 rounded-full text-white font-extrabold" style={{ background: `var(--${color})` }}>YOU</span>}
        {voice && <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full grid place-items-center text-white" style={{ background: voice.muted ? '#71717a' : '#22c55e' }}>{voice.muted ? <MicOff size={11} /> : <Mic size={11} />}</span>}
        {reaction && (
          <span key={reaction.key} className="float-up absolute left-1/2 -top-2 text-3xl z-20">
            {reaction.emoji}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className={`flex items-center gap-1 font-extrabold text-sm leading-tight ${mirror ? 'justify-end' : ''}`}>
          <span className="truncate">{player.name}</span>
          {player.isHost && <Crown size={12} className="text-amber-500 flex-none" aria-label="Host" />}
          {player.isBot && <Bot size={13} className="text-muted flex-none" aria-label="Bot" />}
          {!player.connected && !player.isBot && <WifiOff size={12} className="text-rose-500 flex-none" aria-label="Offline" />}
        </div>
        {snakes ? (
          <div className={`flex items-center gap-1.5 mt-1 ${mirror ? 'flex-row-reverse' : ''}`} aria-label={`On square ${game.pos[seat]}`}>
            <div className="h-1.5 flex-1 max-w-20 rounded-full overflow-hidden" style={{ background: 'color-mix(in srgb, var(--text) 12%, transparent)' }}>
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${game.pos[seat]}%`, background: `var(--${color})` }} />
            </div>
            <span className="text-[10px] font-extrabold tabular-nums">{game.pos[seat] || 'Start'}</span>
          </div>
        ) : (
        <div className={`flex items-center gap-1 mt-1 ${mirror ? 'justify-end' : ''}`} aria-label={`${home} of ${game.settings.tokensToWin} tokens home`}>
          {Array.from({ length: game.settings.tokensToWin }, (_, i) => (
            <span key={i} className="w-2 h-2 rounded-full" style={{ background: i < home ? `var(--${color})` : 'color-mix(in srgb, var(--text) 15%, transparent)' }} />
          ))}
          {teamTag && <span className="text-[10px] font-extrabold text-muted ml-1">{teamTag}</span>}
        </div>
        )}
        <div className="text-[11px] font-bold text-muted truncate mt-0.5 h-4">{status}</div>
      </div>
      <div className={`h-[58px] grid place-items-center flex-none ${active || (place && game.phase === 'over') ? 'w-[46px] sm:w-[58px]' : 'w-0'}`}>
        {active ? (
          <Dice value={diceVal} rollKey={diceKey} canRoll={canRoll} onRoll={onRoll} color={color} />
        ) : place && game.phase === 'over' ? (
          <span className="text-3xl">{['🥇', '🥈', '🥉', '🎖️'][place - 1]}</span>
        ) : null}
      </div>
      {remaining > 0 && (
        <div className="absolute left-3 right-3 bottom-0.5 h-1 rounded-full overflow-hidden" style={{ background: 'color-mix(in srgb, var(--text) 10%, transparent)' }}>
          <div key={game.deadline} className="h-full rounded-full timer-bar" style={{ background: `var(--${color})`, animationDuration: `${remaining}ms` }} />
        </div>
      )}
    </div>
  );
});

/**
 * Shared game screen for online rooms and offline games.
 * players[seat]: { name, avatar, isBot, connected, left, isMe, isHost, voiceId }
 */
export default function GameView({ game, players, controlled, onRoll, onMove, topBar, side, voice = {}, reactions = [], onReact, end, timeOffset = 0, modeLabel, online, gameKey }) {
  const [dice, setDice] = useState(() => ({ vals: game.dice ? { [game.turn]: game.dice } : {}, keys: {} }));
  const [banners, setBanners] = useState([]);
  const [autoReacts, setAutoReacts] = useState([]);
  const [showOverlay, setShowOverlay] = useState(game.phase === 'over');
  const lastSeq = useRef(game.event?.seq ?? -1);
  const lastTurn = useRef(game.turnId);
  const recorded = useRef(game.phase === 'over');

  const banner = useCallback((text) => {
    const id = Math.random();
    setBanners((b) => [...b.slice(-1), { id, text }]);
    setTimeout(() => setBanners((b) => b.filter((x) => x.id !== id)), 2000);
  }, []);
  const autoReact = useCallback((seat, emoji) => {
    const key = Math.random();
    setAutoReacts((r) => [...r, { seat, emoji, key }]);
    setTimeout(() => setAutoReacts((r) => r.filter((x) => x.key !== key)), 2200);
  }, []);

  // react to game events: dice animation, sounds, banners
  useEffect(() => {
    const e = game.event;
    if (!e || e.seq === lastSeq.current) return;
    lastSeq.current = e.seq;
    const name = (s) => players[s]?.name || 'Someone';
    if (game.kind === 'snakes') {
      if (e.type !== 'move' && e.type !== 'stuck') return;
      setDice((d) => ({ vals: { ...d.vals, [e.seat]: e.dice }, keys: { ...d.keys, [e.seat]: e.seq } }));
      sfx.roll();
      if (e.dice === 6 && e.extra) {
        sfx.six();
        setTimeout(() => autoReact(e.seat, pick(SIX_LINES)), 650);
      }
      if (e.type === 'stuck') {
        setTimeout(() => {
          sfx.meh();
          banner(`${name(e.seat)} needs exactly ${e.need} 🎯`);
        }, SNL.dice + 100);
      } else if (e.via) {
        const at = SNL.dice + (e.to - e.from) * SNL.step + 250;
        const vars = { a: name(e.seat), to: e.to, final: e.final };
        setTimeout(() => {
          if (e.via === 'snake') {
            sfx.snake();
            vibrate([30, 30, 30, 30, 80]);
            banner(fill(pick(SNAKE_LINES), vars));
            autoReact(e.seat, pick(['😱', '🫠', '😵‍💫', '💀']));
          } else {
            sfx.ladder();
            banner(fill(pick(LADDER_LINES), vars));
            autoReact(e.seat, pick(['🤩', '🚀', '😎']));
          }
        }, at);
      }
      return;
    }
    if (e.type === 'roll' || e.type === 'no-move' || e.type === 'three-sixes') {
      setDice((d) => ({ vals: { ...d.vals, [e.seat]: e.dice }, keys: { ...d.keys, [e.seat]: e.seq } }));
      sfx.roll();
      if (e.type === 'three-sixes') {
        setTimeout(() => {
          sfx.buzzer();
          banner(`Triple six! ${name(e.seat)} loses the turn 😵`);
        }, 700);
      } else if (e.dice === 6) {
        sfx.six();
        setTimeout(() => autoReact(e.seat, pick(SIX_LINES)), 650);
      }
      if (e.type === 'no-move') setTimeout(() => (sfx.meh(), controlled.includes(e.seat) && banner(pick(['No moves possible 😶', 'The dice said nope 🙅', 'Better luck next roll 🥲']))), 700);
    } else if (e.type === 'move') {
      const steps = e.from === -1 ? 1 : e.to - e.from;
      const arrive = steps * STEP_MS + 40;
      if (e.from === -1) sfx.release();
      if (e.captures.length) {
        setTimeout(() => {
          sfx.capture();
          vibrate([40, 40, 60]);
          const victim = name(e.captures[0].seat);
          banner(pick(CAPTURE_LINES).replace('{a}', name(e.seat)).replace('{b}', victim));
          autoReact(e.seat, '😈');
          autoReact(e.captures[0].seat, '😭');
        }, arrive);
      }
      if (e.reachedHome) setTimeout(() => (sfx.home(), autoReact(e.seat, '🏠')), arrive);
      if (e.finished && game.phase !== 'over') setTimeout(() => banner(`${name(e.seat)} finished ${ordinal(game.finished.indexOf(e.seat) + 1)}! 🏆`), arrive + 200);
    }
  }, [game, players, controlled, banner, autoReact]);

  // your-turn cue
  useEffect(() => {
    if (game.turnId === lastTurn.current) return;
    lastTurn.current = game.turnId;
    if (game.phase === 'roll' && controlled.includes(game.turn) && controlled.length === 1) {
      sfx.turn();
      vibrate(25);
    }
  }, [game.turnId, game.phase, game.turn, controlled]);

  // game over: celebrate + record stats once per game
  useEffect(() => {
    if (game.phase !== 'over') {
      recorded.current = false;
      setShowOverlay(false);
      return;
    }
    if (recorded.current) return;
    recorded.current = true;
    const mySeat = players.findIndex((p) => p?.isMe);
    const won = game.winner?.seats.includes(mySeat);
    const t = setTimeout(() => {
      setShowOverlay(true);
      if (won || mySeat < 0) sfx.win();
      else sfx.lose();
    }, 900 + (game.kind === 'snakes' ? snlAnimMs(game.event) : 0));
    if (mySeat >= 0) {
      recordMatch({
        place: game.winner?.team !== undefined ? (won ? 1 : 2) : game.finished.indexOf(mySeat) + 1,
        won,
        players: players.filter((p, i) => p && i !== mySeat).map((p) => p.name),
        mode: modeLabel,
        captures: game.stats[mySeat].captures || 0,
        sixes: game.stats[mySeat].sixes,
        online,
      });
    }
    return () => clearTimeout(t);
  }, [game.phase, gameKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const canRoll = game.phase === 'roll' && controlled.includes(game.turn);
  const movable = game.phase === 'move' && controlled.includes(game.turn) ? game.legal : [];
  const roll = useCallback(() => {
    sfx.unlock();
    onRoll(game.turn);
  }, [onRoll, game.turn]);
  const move = useCallback((token) => onMove(game.turn, token), [onMove, game.turn]);

  // keyboard: space/enter to roll, 1-4 to move a token
  useEffect(() => {
    const onKey = (ev) => {
      if (ev.target.closest('input,textarea,[contenteditable]')) return;
      if ((ev.code === 'Space' || ev.key === 'Enter') && canRoll) {
        ev.preventDefault();
        roll();
      }
      const n = Number(ev.key) - 1;
      if (n >= 0 && n < 4 && movable.includes(n)) move(n);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canRoll, movable, roll, move]);

  const allReacts = [...reactions, ...autoReacts];
  const cardFor = (color, mirror) => {
    const seat = game.seats.indexOf(color);
    if (seat < 0) return <div aria-hidden="true" />;
    const r = allReacts.filter((x) => x.seat === seat).slice(-1)[0];
    const p = players[seat];
    return (
      <PlayerCard
        seat={seat}
        player={p}
        game={game}
        controlled={controlled.includes(seat)}
        diceVal={dice.vals[seat] || 1}
        diceKey={dice.keys[seat] || 0}
        onRoll={roll}
        reaction={r}
        voice={p?.voiceId ? voice[p.voiceId] : null}
        timeOffset={timeOffset}
        mirror={mirror}
      />
    );
  };
  const spectatorReacts = reactions.filter((r) => r.seat == null).slice(-3);

  return (
    <div className="min-h-dvh flex flex-col">
      {topBar}
      <main className="flex-1 flex flex-col lg:flex-row items-center lg:items-start justify-center gap-4 px-2 sm:px-4 pb-4">
        <div className="w-full flex flex-col gap-2" style={{ maxWidth: 'min(100%, calc(100dvh - 300px), 640px)', minWidth: 'min(100%, 300px)' }}>
          <div className="grid grid-cols-2 gap-2">
            {cardFor('red', false)}
            {cardFor('green', true)}
          </div>
          <div className="relative p-1.5">
            {game.kind === 'snakes' ? (
              <Suspense fallback={<div className="board" />}>
                <SnakesBoard game={game} />
              </Suspense>
            ) : (
              <Board game={game} movable={movable} onMove={move} />
            )}
            <div className="absolute inset-x-0 top-[38%] z-30 pointer-events-none" aria-live="polite">
              {banners.map((b) => (
                <div key={b.id} className="banner absolute left-1/2 top-1/2 w-max max-w-[92%] text-center glass rounded-2xl px-4 py-2.5 font-display text-base sm:text-lg font-semibold" style={{ background: 'var(--surface-strong)' }}>
                  {b.text}
                </div>
              ))}
            </div>
            {spectatorReacts.map((r) => (
              <span key={r.key} className="float-up absolute left-1/2 bottom-6 z-30 text-xs font-bold glass rounded-full px-2 py-1">
                {r.emoji} {r.name}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {cardFor('blue', false)}
            {cardFor('yellow', true)}
          </div>
          {onReact && (
            <div className="flex justify-center gap-1 mt-1" role="group" aria-label="Quick reactions">
              {QUICK_REACTIONS.map((e) => (
                <button key={e} className="w-9 h-9 rounded-xl text-xl transition-transform hover:scale-125 active:scale-90" onClick={() => onReact(e)} aria-label={`React ${e}`}>
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
        {side}
      </main>
      {showOverlay && game.phase === 'over' && (
        <Suspense fallback={null}>
          <WinnerOverlay game={game} players={players} end={end} onClose={() => setShowOverlay(false)} />
        </Suspense>
      )}
    </div>
  );
}
