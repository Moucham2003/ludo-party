import { memo, useEffect, useState } from 'react';
import { BASE, HOME, SAFE_SQUARES, START_OFFSET } from '@shared/ludo.js';
import { BASE_ORIGIN, HOME_COLUMN, TRACK, baseSpot, stackOffset, tokenPoint } from '../lib/board.js';
import { sfx } from '../lib/sound.js';

export const STEP_MS = 120;
const START_COLOR = Object.fromEntries(Object.entries(START_OFFSET).map(([c, i]) => [i, c]));

function starPoints(cx, cy, R = 0.3, r = 0.13) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const rad = k % 2 ? r : R;
    const a = (Math.PI / 5) * k - Math.PI / 2;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(3)},${(cy + rad * Math.sin(a)).toFixed(3)}`);
  }
  return pts.join(' ');
}

const ENTRY_ARROW = {
  red: { cell: [7, 0], rot: 0 },
  green: { cell: [0, 7], rot: 90 },
  yellow: { cell: [7, 14], rot: 180 },
  blue: { cell: [14, 7], rot: 270 },
};

const BoardSvg = memo(function BoardSvg() {
  return (
    <svg viewBox="0 0 15 15" aria-hidden="true">
      {TRACK.map(([r, c], i) => {
        const startColor = START_COLOR[i];
        return (
          <g key={i}>
            <rect x={c + 0.05} y={r + 0.05} width={0.9} height={0.9} rx={0.17} className={startColor ? `f-${startColor}` : 'cell'} />
            {SAFE_SQUARES.has(i) && !startColor && <polygon points={starPoints(c + 0.5, r + 0.5)} className="star" />}
            {startColor && <polygon points={starPoints(c + 0.5, r + 0.5)} fill="#fff" opacity={0.85} />}
          </g>
        );
      })}
      {Object.entries(HOME_COLUMN).map(([color, cells]) =>
        cells.map(([r, c], i) => <rect key={color + i} x={c + 0.05} y={r + 0.05} width={0.9} height={0.9} rx={0.17} className={`f-${color}`} opacity={0.55 + i * 0.09} />),
      )}
      {Object.entries(ENTRY_ARROW).map(([color, { cell: [r, c], rot }]) => (
        <path key={color} d="M-0.22,-0.2 L0.2,0 L-0.22,0.2 Z" className={`f-${color}`} transform={`translate(${c + 0.5} ${r + 0.5}) rotate(${rot})`} />
      ))}
      {Object.entries(BASE_ORIGIN).map(([color, [x, y]]) => (
        <g key={color}>
          <rect x={x + 0.08} y={y + 0.08} width={5.84} height={5.84} rx={0.75} className={`f-${color}`} />
          <rect x={x + 0.85} y={y + 0.85} width={4.3} height={4.3} rx={0.6} className="base-inner" />
          {[0, 1, 2, 3].map((i) => {
            const [cx, cy] = baseSpot(color, i);
            return <circle key={i} cx={cx} cy={cy} r={0.6} className={`f-${color}`} opacity={0.22} />;
          })}
        </g>
      ))}
      <polygon points="6,6 6,9 7.5,7.5" className="f-red" />
      <polygon points="6,6 9,6 7.5,7.5" className="f-green" />
      <polygon points="9,6 9,9 7.5,7.5" className="f-yellow" />
      <polygon points="6,9 9,9 7.5,7.5" className="f-blue" />
      <polygon points="6,6 9,6 9,9 6,9" fill="none" stroke="var(--board)" strokeWidth={0.08} />
    </svg>
  );
});

function Token({ color, index, progress, offset, scale, movable, onMove, captureDelay, stepSound }) {
  const [shown, setShown] = useState(progress);
  const [hop, setHop] = useState(0);

  useEffect(() => {
    if (shown === progress) return;
    let t;
    if (progress === BASE) t = setTimeout(() => setShown(BASE), captureDelay);
    else if (shown === BASE || progress < shown) t = setTimeout(() => setShown(progress), 0);
    else
      t = setTimeout(() => {
        setShown((s) => s + 1);
        setHop((h) => h + 1);
        if (stepSound) sfx.step();
      }, STEP_MS);
    return () => clearTimeout(t);
  }, [progress, shown, captureDelay, stepSound]);

  const settled = shown === progress;
  const [x, y] = tokenPoint(color, shown, index);
  const [dx, dy] = settled ? offset : [0, 0];
  const s = settled ? scale : 1;
  return (
    <button
      type="button"
      className={`token c-${color} ${movable ? 'movable' : ''} ${shown === BASE && progress === BASE ? 'is-home-jump' : ''}`}
      style={{ left: `${((x + dx) / 15) * 100}%`, top: `${((y + dy) / 15) * 100}%`, '--s': s }}
      onClick={movable ? () => onMove(index) : undefined}
      tabIndex={movable ? 0 : -1}
      aria-label={movable ? `Move ${color} token ${index + 1}` : `${color} token ${index + 1}`}
      disabled={!movable}
    >
      <div className="hop" key={hop}>
        <div className="pawn" />
      </div>
    </button>
  );
}

/**
 * @param game      engine state
 * @param movable   token indices the local player can move now
 * @param onMove    (tokenIndex) => void
 */
function Board({ game, movable, onMove }) {
  const e = game.event;
  // delay captured tokens so they leave after the capturer arrives
  const captureDelay = {};
  if (e?.type === 'move' && e.captures.length) {
    const steps = e.from === BASE ? 1 : e.to - e.from;
    e.captures.forEach((c) => (captureDelay[`${c.seat}:${c.token}`] = steps * STEP_MS + 60));
  }

  const tokens = [];
  game.seats.forEach((color, seat) => game.tokens[seat].forEach((p, i) => tokens.push({ seat, color, i, p })));
  const groups = new Map();
  tokens.forEach((t) => {
    if (t.p === BASE) return;
    const key = t.p === HOME ? `home-${t.color}` : tokenPoint(t.color, t.p, t.i).join(',');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  });
  const layout = {};
  groups.forEach((list) => list.forEach((t, k) => (layout[`${t.seat}:${t.i}`] = { offset: stackOffset(list.length, k), scale: list.length > 1 ? (list.length > 2 ? 0.58 : 0.7) : 1 })));
  const turnColor = game.phase !== 'over' ? game.seats[game.turn] : null;
  const [bx, by] = turnColor ? BASE_ORIGIN[turnColor] : [0, 0];

  return (
    <div className="board">
      <BoardSvg />
      {turnColor && (
        <svg viewBox="0 0 15 15" aria-hidden="true" style={{ pointerEvents: 'none' }}>
          <rect x={bx + 0.08} y={by + 0.08} width={5.84} height={5.84} rx={0.75} fill="none" stroke="#fff" strokeWidth={0.14} className="turn-glow" />
        </svg>
      )}
      {tokens.map((t) => {
        const key = `${t.seat}:${t.i}`;
        const isMovable = t.seat === game.turn && movable.includes(t.i);
        return (
          <Token
            key={t.color + t.i}
            color={t.color}
            index={t.i}
            progress={t.p}
            offset={layout[key]?.offset || [0, 0]}
            scale={layout[key]?.scale || 1}
            movable={isMovable}
            onMove={onMove}
            captureDelay={captureDelay[key] || 0}
            stepSound={e?.type === 'move' && e.seat === t.seat && e.token === t.i}
          />
        );
      })}
    </div>
  );
}

export default memo(Board);
