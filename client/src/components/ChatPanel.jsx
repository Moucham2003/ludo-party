import { memo, useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, Smile, Sticker, X } from 'lucide-react';
import { Avatar } from './ui.jsx';

const EMOJIS = ['😀', '😂', '🤣', '😅', '😎', '🥳', '😜', '🤔', '😏', '😭', '😡', '🥺', '😱', '🤯', '😴', '🤡', '👍', '👎', '👏', '🙏', '💪', '🔥', '💯', '🎉', '❤️', '💔', '🍀', '🎲', '👑', '💀', '👀', '✨'];
const STICKERS = ['🎉', '😂', '🔥', '😭', '🤯', '👑', '💀', '🙏', '😈', '🫠', '🥶', '🏆'];
const QUICK = ['Nice move! 👏', 'GG 🤝', 'Lucky! 🍀', 'Hurry up ⏳', 'Oops 😅', 'Watch out 😈', 'Revenge time 😤', 'Well played 🙌'];

const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function ChatPanel({ messages, onSend, myPid, onClose, className = '' }) {
  const [text, setText] = useState('');
  const [picker, setPicker] = useState(null); // 'emoji' | 'sticker' | null
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const send = (payload) => {
    onSend(payload);
    setPicker(null);
  };
  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    send({ text: text.trim() });
    setText('');
  };

  return (
    <section className={`glass rounded-3xl flex flex-col overflow-hidden ${className}`} aria-label="Chat">
      <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--line)' }}>
        <div className="flex items-center gap-2 font-display font-semibold">
          <MessageCircle size={18} /> Chat
        </div>
        {onClose && (
          <button className="icon-btn !w-8 !h-8" onClick={onClose} aria-label="Close chat">
            <X size={16} />
          </button>
        )}
      </div>
      <div ref={listRef} className="flex-1 overflow-y-auto scrollbar-thin px-3 py-2 space-y-2 min-h-0">
        {messages.length === 0 && <p className="text-center text-sm text-muted py-6">Say hi 👋 — messages appear here.</p>}
        {messages.map((m) =>
          m.kind === 'system' ? (
            <div key={m.id} className="text-center text-[11px] font-bold text-muted py-0.5">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className={`flex gap-2 ${m.pid && m.pid === myPid ? 'flex-row-reverse' : ''}`}>
              <Avatar emoji={m.avatar} color={m.color} size={28} />
              <div className={`min-w-0 max-w-[78%] ${m.pid && m.pid === myPid ? 'text-right' : ''}`}>
                <div className="text-[11px] font-extrabold leading-tight">
                  <span className={m.color ? `text-c-${m.color}` : 'text-muted'}>{m.name}</span>
                  {m.spectator && <span className="text-muted"> · 👀</span>}
                  <span className="text-muted font-semibold ml-1">{time(m.at)}</span>
                </div>
                {m.kind === 'sticker' ? (
                  <div className="text-5xl leading-tight pop-in">{m.text}</div>
                ) : (
                  <div
                    className="inline-block text-left rounded-2xl px-3 py-1.5 text-sm font-semibold break-words mt-0.5"
                    style={{ background: m.pid && m.pid === myPid ? 'linear-gradient(135deg,var(--accent),var(--accent2))' : 'color-mix(in srgb, var(--text) 7%, transparent)', color: m.pid && m.pid === myPid ? '#fff' : undefined }}
                  >
                    {m.text}
                  </div>
                )}
              </div>
            </div>
          ),
        )}
      </div>
      <div className="flex gap-1.5 overflow-x-auto scrollbar-thin px-3 pb-2 pt-1">
        {QUICK.map((q) => (
          <button key={q} className="chip whitespace-nowrap hover:brightness-95" onClick={() => send({ text: q })}>
            {q}
          </button>
        ))}
      </div>
      {picker && (
        <div className="grid grid-cols-8 gap-1 px-3 pb-2" role="listbox" aria-label={picker === 'emoji' ? 'Emoji' : 'Stickers'}>
          {(picker === 'emoji' ? EMOJIS : STICKERS).map((e) => (
            <button
              key={e}
              className={`rounded-lg hover:scale-110 transition-transform ${picker === 'sticker' ? 'text-3xl' : 'text-xl'}`}
              onClick={() => {
                if (picker === 'sticker') send({ text: e, kind: 'sticker' });
                else {
                  setText((t) => (t + e).slice(0, 280));
                  inputRef.current?.focus();
                }
              }}
              aria-label={e}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="flex items-center gap-1.5 p-2 border-t" style={{ borderColor: 'var(--line)' }}>
        <button type="button" className="icon-btn !w-9 !h-9 flex-none" aria-label="Emoji" aria-pressed={picker === 'emoji'} onClick={() => setPicker((p) => (p === 'emoji' ? null : 'emoji'))}>
          <Smile size={18} />
        </button>
        <button type="button" className="icon-btn !w-9 !h-9 flex-none" aria-label="Stickers" aria-pressed={picker === 'sticker'} onClick={() => setPicker((p) => (p === 'sticker' ? null : 'sticker'))}>
          <Sticker size={18} />
        </button>
        <input ref={inputRef} className="input !py-2 min-w-0" value={text} onChange={(e) => setText(e.target.value)} placeholder="Message…" maxLength={280} aria-label="Chat message" />
        <button type="submit" className="btn btn-primary !px-3 !py-2 flex-none" aria-label="Send" disabled={!text.trim()}>
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}

export default memo(ChatPanel);
