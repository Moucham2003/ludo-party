import { PRESETS } from '@shared/ludo.js';
import { Seg, Toggle } from './ui.jsx';

const PRESET_INFO = {
  classic: 'Traditional rules. Roll a 6 to leave base, bring all 4 tokens home.',
  quick: 'Shorter game: leave base on 1 or 6, first to bring 2 tokens home.',
  rush: 'Fast & chaotic: tokens start on the board, 2 tokens home wins.',
  custom: 'Your own mix of rules.',
};

export function rulesSummary(s) {
  const parts = [`${s.tokensToWin} token${s.tokensToWin > 1 ? 's' : ''} to win`];
  if (s.startOut) parts.push('start on board');
  parts.push(s.releaseOnOne ? 'release on 1 or 6' : 'release on 6');
  if (s.teamMode) parts.push('2 vs 2 teams');
  if (s.turnTimer) parts.push(`${s.turnTimer}s turns`);
  if (!s.threeSixes) parts.push('no triple-six rule');
  return parts;
}

export default function RulesForm({ value, onChange, showTimer = true, playerCount }) {
  const set = (patch) => {
    const next = { ...value, ...patch };
    // switching any individual rule turns the preset into "custom" unless it still matches a preset
    if (!('preset' in patch)) {
      const match = Object.entries(PRESETS).find(([, p]) => Object.keys(p).every((k) => p[k] === next[k]));
      next.preset = match ? match[0] : 'custom';
    }
    onChange(next);
  };
  const choosePreset = (preset) => (preset === 'custom' ? set({ preset }) : onChange({ ...value, ...PRESETS[preset], preset }));

  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5">Mode</div>
        <Seg
          label="Game mode"
          value={value.preset}
          onChange={choosePreset}
          options={[
            { value: 'classic', label: 'Classic' },
            { value: 'quick', label: 'Quick' },
            { value: 'rush', label: 'Rush' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
        <p className="text-xs text-muted mt-1.5">{PRESET_INFO[value.preset]}</p>
      </div>
      <div>
        <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5">Tokens home to win</div>
        <Seg label="Tokens to win" value={value.tokensToWin} onChange={(v) => set({ tokensToWin: v })} options={[1, 2, 3, 4].map((n) => ({ value: n, label: n }))} />
      </div>
      {showTimer && (
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5">Turn timer</div>
          <Seg
            label="Turn timer"
            value={value.turnTimer}
            onChange={(v) => onChange({ ...value, turnTimer: v })}
            options={[
              { value: 0, label: 'Off' },
              { value: 15, label: '15s' },
              { value: 30, label: '30s' },
              { value: 45, label: '45s' },
            ]}
          />
        </div>
      )}
      <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
        <Toggle label="Release on 1 or 6" hint="Otherwise only a 6 brings a token out" checked={value.releaseOnOne} onChange={(v) => set({ releaseOnOne: v })} />
        <Toggle label="Start on the board" hint="Tokens begin on their start square" checked={value.startOut} onChange={(v) => set({ startOut: v })} />
        <Toggle label="Capture bonus turn" hint="Extra roll after capturing a token" checked={value.captureBonus} onChange={(v) => set({ captureBonus: v })} />
        <Toggle label="Three sixes ends turn" hint="Rolling 6-6-6 forfeits the turn" checked={value.threeSixes} onChange={(v) => set({ threeSixes: v })} />
        <Toggle
          label="Team up (2 vs 2)"
          hint={playerCount !== undefined && playerCount !== 4 ? 'Needs exactly 4 players — ignored otherwise' : 'Red + Yellow vs Green + Blue'}
          checked={value.teamMode}
          onChange={(v) => onChange({ ...value, teamMode: v })}
        />
      </div>
    </div>
  );
}

export function snakesSummary(s) {
  const parts = [s.board === 'wild' ? 'Wild board — extra snakes' : 'Classic board'];
  parts.push(s.sixExtra ? '6 rolls again' : 'no bonus on 6');
  parts.push(s.exactFinish ? 'exact roll to finish' : 'any roll finishes');
  if (s.turnTimer) parts.push(`${s.turnTimer}s turns`);
  return parts;
}

export const summaryFor = (gameType, s) => (gameType === 'snakes' ? snakesSummary(s) : rulesSummary(s));

export function SnakesRulesForm({ value, onChange, showTimer = true }) {
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5">Board</div>
        <Seg
          label="Board"
          value={value.board}
          onChange={(board) => set({ board })}
          options={[
            { value: 'classic', label: '🪜 Classic' },
            { value: 'wild', label: '🐍 Wild' },
          ]}
        />
        <p className="text-xs text-muted mt-1.5">{value.board === 'wild' ? 'More snakes, more chaos, more drama.' : 'A friendly mix of snakes and ladders.'}</p>
      </div>
      {showTimer && (
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-muted mb-1.5">Turn timer</div>
          <Seg
            label="Turn timer"
            value={value.turnTimer}
            onChange={(v) => set({ turnTimer: v })}
            options={[
              { value: 0, label: 'Off' },
              { value: 15, label: '15s' },
              { value: 30, label: '30s' },
              { value: 45, label: '45s' },
            ]}
          />
        </div>
      )}
      <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
        <Toggle label="Roll again on 6" hint="Up to three times in a row" checked={value.sixExtra} onChange={(v) => set({ sixExtra: v })} />
        <Toggle label="Exact roll to finish" hint="Overshooting 100 means you stay put" checked={value.exactFinish} onChange={(v) => set({ exactFinish: v })} />
      </div>
    </div>
  );
}

export function GameRulesForm({ gameType, ...props }) {
  return gameType === 'snakes' ? <SnakesRulesForm {...props} /> : <RulesForm {...props} />;
}
