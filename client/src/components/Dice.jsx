import { memo, useEffect, useRef, useState } from 'react';

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const SHOW = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const FACE_CLASS = { 1: 'f1 one', 2: 'f2', 3: 'f3', 4: 'f4', 5: 'f5', 6: 'f6' };

function Face({ n }) {
  return (
    <div className={`face ${FACE_CLASS[n]}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={PIPS[n].includes(i) ? 'pip' : ''} />
      ))}
    </div>
  );
}

/**
 * 3D dice. `rollKey` changes on every new roll so the cube spins even when the
 * value repeats.
 */
function Dice({ value, rollKey, canRoll, onRoll, color, size = 46, label }) {
  const turns = useRef(0);
  const lastKey = useRef(rollKey);
  const [rot, setRot] = useState(() => SHOW[value || 1]);

  useEffect(() => {
    if (rollKey !== lastKey.current) {
      lastKey.current = rollKey;
      turns.current += 1;
    }
    const [x, y] = SHOW[value || 1];
    setRot([x + turns.current * 720, y + turns.current * 720]);
  }, [value, rollKey]);

  return (
    <button
      type="button"
      className={`dice-btn ${canRoll ? 'ready' : ''}`}
      onClick={canRoll ? onRoll : undefined}
      disabled={!canRoll}
      aria-label={canRoll ? 'Roll the dice' : label || `Dice showing ${value || 1}`}
      style={{ '--pc': color ? `var(--${color})` : undefined }}
    >
      <div className="dice" style={{ '--size': `${size}px` }}>
        <div className="cube" style={{ transform: `rotateX(${rot[0]}deg) rotateY(${rot[1]}deg)` }}>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Face key={n} n={n} />
          ))}
        </div>
      </div>
    </button>
  );
}

export default memo(Dice);
