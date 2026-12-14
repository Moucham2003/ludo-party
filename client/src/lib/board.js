import { absPos, BASE, HOME, LAST_TRACK } from '@shared/ludo.js';

// [row, col] of the 52 shared track squares on the 15x15 grid, clockwise from red's start.
export const TRACK = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

export const HOME_COLUMN = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

export const BASE_ORIGIN = { red: [0, 0], green: [9, 0], yellow: [9, 9], blue: [0, 9] }; // [x, y]
export const HOME_POINT = { red: [6.55, 7.5], green: [7.5, 6.55], yellow: [8.45, 7.5], blue: [7.5, 8.45] };
const BASE_SPOT = [[-1.05, -1.05], [1.05, -1.05], [-1.05, 1.05], [1.05, 1.05]];

export function baseSpot(color, i) {
  const [x0, y0] = BASE_ORIGIN[color];
  return [x0 + 3 + BASE_SPOT[i][0], y0 + 3 + BASE_SPOT[i][1]];
}

/** Center point ([x, y] in cell units) of a token. */
export function tokenPoint(color, progress, index) {
  if (progress === BASE) return baseSpot(color, index);
  if (progress === HOME) return HOME_POINT[color];
  if (progress <= LAST_TRACK) {
    const [r, c] = TRACK[absPos(color, progress)];
    return [c + 0.5, r + 0.5];
  }
  const [r, c] = HOME_COLUMN[color][progress - LAST_TRACK - 1];
  return [c + 0.5, r + 0.5];
}

const STACK = {
  2: [[-0.2, 0], [0.2, 0]],
  3: [[-0.2, -0.17], [0.2, -0.17], [0, 0.2]],
  4: [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]],
};
export function stackOffset(n, k) {
  if (n <= 1) return [0, 0];
  const table = STACK[Math.min(n, 4)];
  return table[k % table.length];
}
