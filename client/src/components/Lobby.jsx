import { useEffect, useState } from 'react';
import { Bot, Copy, Crown, Eye, Play, Send, Settings2, Share2, UserPlus, X } from 'lucide-react';
import { colorsForCount } from '@shared/ludo.js';
import { Avatar, Modal } from './ui.jsx';
import { GameRulesForm, summaryFor } from './RulesForm.jsx';
import { GAME_NAMES } from '@shared/games.js';
import { DEFAULT_SETTINGS } from '@shared/ludo.js';
import { DEFAULT_SETTINGS as SNL_DEFAULTS } from '@shared/snakes.js';
import { Seg } from './ui.jsx';

export function inviteUrl(id) {
  return `${location.origin}/room/${id}`;
}

export async function copyInvite(id, toast) {
  const url = inviteUrl(id);
  try {
    await navigator.clipboard.writeText(url);
    toast('🔗 Invite link copied!');
  } catch {
    window.prompt('Copy this invite link:', url);
  }
}

function Countdown({ at, offset }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.ceil((at - (Date.now() + offset)) / 1000));
  return <span>{s}s</span>;
}

export default function Lobby({ room, myPid, isHost, actions, toast, timeOffset }) {
  const [editRules, setEditRules] = useState(false);
  const [draft, setDraft] = useState(room.settings);
  const switchGame = (gameType) => gameType !== room.gameType && actions.saveSettings(gameType === 'snakes' ? SNL_DEFAULTS : DEFAULT_SETTINGS, gameType);
  const url = inviteUrl(room.id);
  const shareText = `Join my ${GAME_NAMES[room.gameType]} game! ${room.gameType === 'snakes' ? '🐍🪜' : '🎲'} Room ${room.id}`;
  const n = room.players.length;
  const colors = colorsForCount(Math.max(2, n));
  const slots = Array.from({ length: 4 }, (_, i) => room.players[i] || null);
  const canStart = n >= 2;

  const nativeShare = async () => {
    try {
      await navigator.share({ title: 'Ludo Party', text: shareText, url });
    } catch {
      /* cancelled */
    }
  };

  return (
    <div className="w-full max-w-xl mx-auto flex flex-col gap-4">
      {room.isPublic ? (
        <div className="glass rounded-3xl p-5 text-center">
          <div className="text-4xl dice-logo inline-block">🎲</div>
          <h1 className="font-display text-2xl font-semibold mt-2">Finding {GAME_NAMES[room.gameType]} players…</h1>
          <p className="text-muted font-bold text-sm mt-1">
            {room.matchStartsAt ? (
              <>
                Starting in <Countdown at={room.matchStartsAt} offset={timeOffset} /> — bots fill any empty seats.
              </>
            ) : (
              'Starting…'
            )}
          </p>
        </div>
      ) : (
        <div className="glass rounded-3xl p-5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-muted">Room code</div>
          <div className="flex items-center justify-between gap-3">
            <div className="font-display text-4xl font-semibold tracking-[0.15em]">{room.id}</div>
            <button className="btn btn-primary" onClick={() => copyInvite(room.id, toast)}>
              <Copy size={16} /> Copy invite link
            </button>
          </div>
          <div className="input mt-3 text-sm truncate select-all !font-semibold text-muted" aria-label="Invite link">
            {url}
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            <a className="btn btn-soft !py-2 text-sm" href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`} target="_blank" rel="noreferrer">
              <span className="text-emerald-500">●</span> WhatsApp
            </a>
            <a className="btn btn-soft !py-2 text-sm" href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">
              <Send size={14} className="text-sky-500" /> Telegram
            </a>
            {typeof navigator !== 'undefined' && navigator.share && (
              <button className="btn btn-soft !py-2 text-sm" onClick={nativeShare}>
                <Share2 size={14} /> More…
              </button>
            )}
          </div>
        </div>
      )}

      <div className="glass rounded-3xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="font-display text-lg font-semibold">
            Players <span className="text-muted">{n}/4</span>
          </div>
          {room.spectators.length > 0 && (
            <span className="chip">
              <Eye size={13} /> {room.spectators.length} watching
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {slots.map((p, i) =>
            p ? (
              <div key={p.pid} className="pop-in relative flex items-center gap-2.5 rounded-2xl p-2.5" style={{ background: `color-mix(in srgb, var(--${colors[i] || 'blue'}) 12%, transparent)`, border: `1px solid color-mix(in srgb, var(--${colors[i] || 'blue'}) 40%, transparent)` }}>
                <Avatar emoji={p.avatar} color={colors[i]} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 font-extrabold text-sm">
                    <span className="truncate">{p.name}</span>
                    {p.pid === room.hostPid && <Crown size={13} className="text-amber-500 flex-none" aria-label="Host" />}
                  </div>
                  <div className="text-[11px] font-bold text-muted">
                    {p.pid === myPid ? 'You' : p.isBot ? 'Computer' : p.connected ? 'Ready' : 'Reconnecting…'}
                    {colors[i] && <span className="capitalize"> · {colors[i]}</span>}
                  </div>
                </div>
                {isHost && p.pid !== myPid && !room.isPublic && (
                  <button className="icon-btn !w-7 !h-7 absolute -top-2 -right-2" onClick={() => actions.kick(p.pid)} aria-label={`Remove ${p.name}`}>
                    <X size={13} />
                  </button>
                )}
              </div>
            ) : (
              <div key={`empty${i}`} className="flex items-center gap-2.5 rounded-2xl p-2.5 border-2 border-dashed" style={{ borderColor: 'var(--line)' }}>
                <div className="w-10 h-10 rounded-full grid place-items-center text-muted" style={{ background: 'color-mix(in srgb, var(--text) 6%, transparent)' }}>
                  <UserPlus size={18} />
                </div>
                <div className="flex-1 text-sm font-bold text-muted">Waiting…</div>
                {isHost && !room.isPublic && (
                  <button className="btn btn-soft !px-2.5 !py-1.5 text-xs" onClick={actions.addBot}>
                    <Bot size={14} /> Add bot
                  </button>
                )}
              </div>
            ),
          )}
        </div>
      </div>

      <div className="glass rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <div className="font-display text-lg font-semibold">
            {room.gameType === 'snakes' ? '🐍 Snakes & Ladders' : <span className="capitalize">🎲 Ludo · {room.settings.preset}</span>}
          </div>
          {isHost && !room.isPublic && (
            <button
              className="btn btn-soft !py-1.5 text-sm"
              onClick={() => {
                setDraft(room.settings);
                setEditRules(true);
              }}
            >
              <Settings2 size={15} /> Edit
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {summaryFor(room.gameType, room.settings).map((r) => (
            <span key={r} className="chip">
              {r}
            </span>
          ))}
        </div>
        {isHost && !room.isPublic && (
          <div className="mt-3">
            <Seg
              label="Game"
              value={room.gameType}
              onChange={switchGame}
              options={[
                { value: 'ludo', label: '🎲 Ludo' },
                { value: 'snakes', label: '🐍 Snakes & Ladders' },
              ]}
            />
          </div>
        )}
        {room.gameType === 'ludo' && room.settings.teamMode && n !== 4 && <p className="text-xs text-amber-600 font-bold mt-2">Team mode needs exactly 4 players — it will be ignored otherwise.</p>}
      </div>

      {!room.isPublic &&
        (isHost ? (
          <button className="btn btn-primary py-3.5 text-lg" disabled={!canStart} onClick={actions.start}>
            <Play size={20} /> {canStart ? 'Start game' : 'Need at least 2 players'}
          </button>
        ) : (
          <div className="text-center text-muted font-bold py-2">Waiting for the host to start the game…</div>
        ))}

      {editRules && (
        <Modal title="Game rules" onClose={() => setEditRules(false)}>
          <GameRulesForm gameType={room.gameType} value={draft} onChange={setDraft} playerCount={n} />
          <button
            className="btn btn-primary w-full mt-5 py-3"
            onClick={() => {
              actions.saveSettings(draft, room.gameType);
              setEditRules(false);
            }}
          >
            Save rules
          </button>
        </Modal>
      )}
    </div>
  );
}
