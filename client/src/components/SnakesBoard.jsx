import { memo, useEffect, useState } from 'react';
import { BOARDS, TIMING } from '@shared/snakes.js';
import { stackOffset } from '../lib/board.js';
import { sfx } from '../lib/sound.js';

/** Center of square n (1..100) in a 10x10 grid, numbered boustrophedon from the bottom-left. */
export function squarePoint(n) {
  const k = Math.min(Math.max(n, 1), 100) - 1;
  const row = Math.floor(k / 10);
  const col = row % 2 === 0 ? k % 10 : 9 - (k % 10);
  return [col + 0.5, 9 - row + 0.5];
}

const SNAKE_COLORS = ['#22c55e', '#a855f7', '#f97316', '#ef4444', '#0ea5e9', '#eab308', '#14b8a6', '#ec4899', '#84cc16', '#6366f1'];

function Snake({ from, to, color, seed }) {
  const [ax, ay] = squarePoint(from); // head
  const [bx, by] = squarePoint(to); // tail
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const waves = Math.max(1, len / 2.2);
  const N = 30;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const env = Math.min(1, t * 4) * (1 - t * 0.3);
    const off = Math.sin(t * waves * Math.PI * 2 + seed) * 0.32 * env;
    pts.push([ax + dx * t + nx * off, ay + dy * t + ny * off]);
  }
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(3)},${p[1].toFixed(3)}`).join('');
  const segs = [];
  for (let i = 0; i < N; i++) {
    const t = i / N;
    segs.push({ d: `M${pts[i][0]},${pts[i][1]}L${pts[i + 1][0]},${pts[i + 1][1]}`, w: 0.3 - 0.22 * t });
  }
  const angle = (Math.atan2(pts[0][1] - pts[2][1], pts[0][0] - pts[2][0]) * 180) / Math.PI;
  const dark = `color-mix(in srgb, ${color} 55%, black)`;
  return (
    <g className="snake">
      {segs.map((s, i) => (
        <path key={`o${i}`} d={s.d} style={{ stroke: dark }} strokeWidth={s.w + 0.07} strokeLinecap="round" fill="none" />
      ))}
      {segs.map((s, i) => (
        <path key={`b${i}`} d={s.d} style={{ stroke: color }} strokeWidth={s.w} strokeLinecap="round" fill="none" />
      ))}
      <path d={d} stroke="#fff" strokeOpacity={0.45} strokeWidth={0.05} strokeDasharray="0.06 0.16" strokeLinecap="round" fill="none" />
      <g transform={`translate(${ax} ${ay}) rotate(${angle})`}>
        <path d="M0.22,0 l0.16,0 m-0.03,0 l0.07,-0.05 m-0.07,0.05 l0.07,0.05" stroke="#e11d48" strokeWidth={0.035} strokeLinecap="round" fill="none" />
        <ellipse rx={0.27} ry={0.22} style={{ fill: color, stroke: dark }} strokeWidth={0.05} />
        {[-1, 1].map((side) => (
          <g key={side} transform={`translate(0.07 ${side * 0.11})`}>
            <circle r={0.085} fill="#fff" stroke={dark} strokeWidth={0.02} />
            <circle r={0.045} cx={0.03 + (side > 0 ? 0.01 : -0.005)} cy={side * 0.015} fill="#111" />
          </g>
        ))}
      </g>
    </g>
  );
}

function Ladder({ from, to }) {
  const [ax, ay] = squarePoint(from);
  const [bx, by] = squarePoint(to);
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const nx = (-dy / len) * 0.17;
  const ny = (dx / len) * 0.17;
  const rungs = [];
  const count = Math.max(2, Math.floor(len / 0.42));
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const x = ax + dx * t;
    const y = ay + dy * t;
    rungs.push(<line key={i} x1={x - nx} y1={y - ny} x2={x + nx} y2={y + ny} className="ladder-rung" />);
  }
  return (
    <g className="ladder">
      <g transform="translate(0.05 0.07)" opacity={0.18}>
        <line x1={ax - nx} y1={ay - ny} x2={bx - nx} y2={by - ny} stroke="#000" strokeWidth={0.1} strokeLinecap="round" />
        <line x1={ax + nx} y1={ay + ny} x2={bx + nx} y2={by + ny} stroke="#000" strokeWidth={0.1} strokeLinecap="round" />
      </g>
      {rungs}
      <line x1={ax - nx} y1={ay - ny} x2={bx - nx} y2={by - ny} className="ladder-rail" />
      <line x1={ax + nx} y1={ay + ny} x2={bx + nx} y2={by + ny} className="ladder-rail" />
    </g>
  );
}

export const SnakesBoardSvg = memo(function SnakesBoardSvg({ board = 'classic' }) {
  const { ladders, snakes } = BOARDS[board] || BOARDS.classic;
  const cells = [];
  for (let n = 1; n <= 100; n++) {
    const [cx, cy] = squarePoint(n);
    const row = Math.floor((n - 1) / 10);
    const tint = (n + row) % 2 === 0;
    cells.push(
      <g key={n}>
        <rect x={cx - 0.47} y={cy - 0.47} width={0.94} height={0.94} rx={0.14} className={tint ? `snl-cell snl-t${row % 4}` : 'snl-cell'} />
        <text x={cx - 0.38} y={cy - 0.22} className="snl-num">
          {n}
        </text>
      </g>,
    );
  }
  const [fx, fy] = squarePoint(100);
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true">
      {cells}
      <text x={fx} y={fy + 0.2} textAnchor="middle" fontSize={0.5}>
        🏆
      </text>
      {Object.entries(ladders).map(([a, b]) => (
        <Ladder key={`l${a}`} from={Number(a)} to={b} />
      ))}
      {Object.entries(snakes).map(([a, b], i) => (
        <Snake key={`s${a}`} from={Number(a)} to={b} color={SNAKE_COLORS[i % SNAKE_COLORS.length]} seed={i * 1.7} />
      ))}
    </svg>
  );
});

function SnakeToken({ color, seat, pos, event, offset, scale }) {
  const [shown, setShown] = useState(pos);
  const [hop, setHop] = useState(0);
  const [slide, setSlide] = useState(null);

  useEffect(() => {
    if (shown === pos) return;
    const e = event;
    if (!e || e.type !== 'move' || e.seat !== seat || e.final !== pos) {
      setSlide(null);
      setShown(pos);
      return;
    }
    const timers = [];
    let t = TIMING.dice;
    for (let p = e.from + 1; p <= e.to; p++) {
      const step = p;
      timers.push(
        setTimeout(() => {
          setSlide(null);
          setShown(step);
          setHop((h) => h + 1);
          sfx.step();
        }, t),
      );
      t += TIMING.step;
    }
    if (e.via) {
      timers.push(
        setTimeout(() => {
          setSlide(e.via);
          setShown(e.final);
        }, t + 250),
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [pos, event, seat]); // eslint-disable-line react-hooks/exhaustive-deps

  const [x, y] = squarePoint(shown);
  const settled = shown === pos;
  const [dx, dy] = settled ? offset : [0, 0];
  return (
    <div
      className={`token snl c-${color} ${slide ? `is-slide slide-${slide}` : ''}`}
      style={{ left: `${(x + dx) * 10}%`, top: `${(y + dy) * 10}%`, '--s': settled ? scale : 1 }}
      aria-label={`${color} on square ${pos || 'start'}`}
      role="img"
    >
      <div className="hop" key={hop}>
        <div className="pawn" />
      </div>
    </div>
  );
}

function SnakesBoard({ game }) {
  const groups = new Map();
  game.pos.forEach((p, seat) => {
    const key = Math.max(p, 1);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(seat);
  });
  const layout = {};
  groups.forEach((list) => list.forEach((seat, k) => (layout[seat] = { offset: stackOffset(list.length, k).map((v) => v * 1.1), scale: list.length > 1 ? 0.72 : 1 })));
  return (
    <div className="board snl-board">
      <SnakesBoardSvg board={game.settings.board} />
      {game.seats.map((color, seat) => (
        <SnakeToken key={color} color={color} seat={seat} pos={game.pos[seat]} event={game.event} offset={layout[seat].offset} scale={layout[seat].scale} />
      ))}
    </div>
  );
}

export default memo(SnakesBoard);
