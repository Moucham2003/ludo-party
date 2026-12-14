import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center p-0 sm:p-4 bg-black/40 fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`slide-up w-full ${wide ? 'sm:max-w-xl' : 'sm:max-w-md'} max-h-[92dvh] overflow-y-auto scrollbar-thin rounded-t-3xl sm:rounded-3xl p-5 outline-none`}
        style={{ background: 'var(--surface-strong)', border: '1px solid var(--line)', boxShadow: 'var(--shadow)' }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Seg({ value, options, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`flex items-center justify-between gap-3 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span>
        <span className="font-bold text-sm">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="relative w-11 h-6 rounded-full transition-colors flex-none"
        style={{ background: checked ? 'var(--accent)' : 'color-mix(in srgb, var(--text) 18%, transparent)' }}
      >
        <span className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform" style={{ transform: checked ? 'translateX(20px)' : 'none' }} />
      </button>
    </label>
  );
}

export function Avatar({ emoji, color, size = 40, speaking = false, className = '' }) {
  return (
    <div
      className={`rounded-full grid place-items-center flex-none select-none transition-shadow ${speaking ? 'speaking-ring' : ''} ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.55,
        background: color ? `color-mix(in srgb, var(--${color}) 28%, var(--surface-strong))` : 'var(--surface-strong)',
        border: `2px solid ${color ? `var(--${color})` : 'var(--line)'}`,
      }}
    >
      {emoji}
    </div>
  );
}

export function Logo({ small = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={`dice-logo grid grid-cols-2 gap-[3px] p-[5px] rounded-xl bg-white shadow-md ${small ? 'w-9 h-9' : 'w-11 h-11'}`}>
        <span className="rounded-[4px] bg-c-red" />
        <span className="rounded-[4px] bg-c-green" />
        <span className="rounded-[4px] bg-c-blue" />
        <span className="rounded-[4px] bg-c-yellow" />
      </div>
      <span className={`font-display font-semibold tracking-tight ${small ? 'text-lg' : 'text-2xl'}`}>
        Ludo<span className="bg-gradient-to-r from-violet-500 to-pink-500 bg-clip-text text-transparent">Party</span>
      </span>
    </div>
  );
}

export function Loader({ label = 'Loading…' }) {
  return (
    <div className="min-h-dvh grid place-items-center">
      <div className="flex flex-col items-center gap-3 text-muted font-bold">
        <div className="w-10 h-10 rounded-xl bg-white shadow-lg dice-logo grid place-items-center text-xl">🎲</div>
        {label}
      </div>
    </div>
  );
}
