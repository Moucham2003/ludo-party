// Drives a Ludo game in real time: validates actions, rolls dice, plays bots / absent
// players and enforces turn timers. Used by the server for online rooms and by the
// browser for offline games against the computer.
import * as L from './ludo.js';


export class GameController {
  /**
   * @param {object} opts
   * @param {object} [opts.state]    existing state to resume
   * @param {string[]} [opts.colors] colors per seat for a new game
   * @param {object} [opts.settings]
   * @param {() => number} opts.rollDie  returns 1..6
   * @param {(seat:number) => 'human'|'bot'|'away'} opts.getMode
   * @param {(state:object) => void} opts.onChange
   */
  constructor({ engine = L, state, colors, settings, rollDie, getMode, onChange, random = Math.random }) {
    this.engine = engine;
    this.state = state || engine.createGame({ colors, settings });
    this.rollDie = rollDie;
    this.getMode = getMode;
    this.onChange = onChange;
    this.random = random;
    this.timer = null;
    this.destroyed = false;
  }

  start() {
    this.schedule();
    this.onChange(this.state);
  }

  apply(result) {
    if (result.error) return { error: result.error };
    this.state = result.state;
    this.schedule();
    this.onChange(this.state);
    return { ok: true };
  }

  roll(seat) {
    return this.apply(this.engine.roll(this.state, seat, this.rollDie()));
  }

  move(seat, token) {
    return this.apply(this.engine.move(this.state, seat, Number(token)));
  }

  /** Re-evaluate timers, e.g. after a player disconnects or reconnects. */
  refresh() {
    this.schedule();
    this.onChange(this.state);
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
  }

  later(ms, fn) {
    const seq = this.state.seq;
    this.timer = setTimeout(() => {
      if (this.destroyed || this.state.seq !== seq) return;
      fn();
    }, ms);
  }

  /** Time the previous event needs to animate on clients before the next action. */
  animationDelay() {
    return this.engine.animationMs(this.state.event);
  }

  schedule() {
    clearTimeout(this.timer);
    const s = this.state;
    s.deadline = null;
    if (s.phase === 'over' || this.destroyed) return;
    const seat = s.turn;
    const mode = this.getMode(seat);
    const anim = this.animationDelay();

    if (s.phase === 'pass') {
      this.later(Math.max(1100, anim + 350), () => this.apply(this.engine.passTurn(this.state)));
      return;
    }
    if (s.phase === 'move') {
      const auto = this.engine.autoMoveToken(s);
      if (auto !== null) {
        this.later(mode === 'human' ? 450 : 600, () => this.move(seat, auto));
        return;
      }
    }
    let delay = null;
    if (mode === 'bot') delay = s.phase === 'roll' ? 650 + anim : 700;
    else if (mode === 'away') delay = 1800 + anim;
    else if (s.settings.turnTimer) {
      delay = s.settings.turnTimer * 1000 + anim;
      s.deadline = Date.now() + delay;
    }
    if (delay === null) return;
    this.later(delay, () => this.autoAct(seat));
  }

  autoAct(seat) {
    const s = this.state;
    if (s.turn !== seat) return;
    if (s.phase === 'roll') this.roll(seat);
    else if (s.phase === 'move') this.move(seat, this.engine.chooseBotMove(s, seat, this.random));
  }
}
