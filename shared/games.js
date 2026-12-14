import * as ludo from './ludo.js';
import * as snakes from './snakes.js';

export const ENGINES = { ludo, snakes };
export const GAME_TYPES = Object.keys(ENGINES);
export const GAME_NAMES = { ludo: 'Ludo', snakes: 'Snakes & Ladders' };
export const engineFor = (type) => ENGINES[type] || ludo;
export const validGameType = (type) => (ENGINES[type] ? type : 'ludo');
