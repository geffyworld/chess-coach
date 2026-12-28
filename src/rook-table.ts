/* King and rook (White) against king (Black), solved exactly by working backwards from every checkmate. Built when first asked for. */
import type { Chess } from 'chess.js';
import { toUci } from './board-facts.ts';

const FILES = 'abcdefgh';
const index = (square: string) => FILES.indexOf(square[0]) + 8 * (Number(square[1]) - 1);
const at = (king: number, rook: number, them: number) => (king << 12) | (rook << 6) | them;
/** No checkmate from here. */
const NEVER = 255;

const STEPS: number[][] = Array.from({ length: 64 }, (_, s) => {
  const to: number[] = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const x = (s & 7) + dx;
      const y = (s >> 3) + dy;
      if ((dx || dy) && x >= 0 && x < 8 && y >= 0 && y < 8) to.push(x + 8 * y);
    }
  return to;
});
/** The squares in each of the four directions, nearest first. */
const LINES: number[][][] = Array.from({ length: 64 }, (_, s) =>
  [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
    const line: number[] = [];
    for (let x = (s & 7) + dx, y = (s >> 3) + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) line.push(x + 8 * y);
    return line;
  })
);
const near = (a: number, b: number) => Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1;

/** The rook covers `square`, unless White's own king is in the way. */
function covers(rook: number, square: number, king: number): boolean {
  if (rook === square) return false;
  if ((rook & 7) === (square & 7)) return !((king & 7) === (rook & 7) && king > rook !== king > square);
  if (rook >> 3 === square >> 3) return !(king >> 3 === rook >> 3 && king > rook !== king > square);
  return false;
}

/** For every position with Black to move: how many half-moves until checkmate, or NEVER. */
function solve(): Uint8Array {
  const black = new Uint8Array(1 << 18).fill(NEVER);
  const white = new Uint8Array(1 << 18).fill(NEVER);
  /** Black's legal moves that don't lose yet. */
  const open = new Uint8Array(1 << 18);
  let front: number[] = [];
  for (let k = 0; k < 64; k++)
    for (let r = 0; r < 64; r++)
      for (let b = 0; b < 64; b++) {
        if (k === r || r === b || near(k, b)) continue;
        let moves = 0;
        for (const to of STEPS[b]) if (!near(k, to) && !covers(r, to, k)) moves += to === r ? 100 : 1; // taking the rook never loses
        open[at(k, r, b)] = moves;
        if (!moves && covers(r, b, k)) {
          black[at(k, r, b)] = 0;
          front.push(at(k, r, b));
        }
      }
  for (let depth = 1; front.length; depth += 2) {
    const won: number[] = [];
    // White could have come from here, if their king was not in check there.
    const mark = (k: number, r: number, b: number) => {
      const id = at(k, r, b);
      if (white[id] !== NEVER || k === r || near(k, b) || covers(r, b, k)) return;
      white[id] = depth;
      won.push(id);
    };
    for (const id of front) {
      const k = id >> 12;
      const r = (id >> 6) & 63;
      const b = id & 63;
      for (const from of STEPS[k]) mark(from, r, b);
      for (const line of LINES[r])
        for (const from of line) {
          if (from === k || from === b) break;
          mark(k, from, b);
        }
    }
    front = [];
    for (const id of won) {
      const k = id >> 12;
      const r = (id >> 6) & 63;
      for (const from of STEPS[id & 63]) {
        if (from === r || near(k, from)) continue;
        const before = at(k, r, from);
        if (black[before] !== NEVER || --open[before]) continue;
        black[before] = depth + 1;
        front.push(before);
      }
    }
  }
  return black;
}

let table: Uint8Array | null = null;

/** Every winning move for White with king and rook against king, with the number of moves to checkmate. Null for any other position. */
export function rookWins(chess: Chess): { uci: string; mate: number }[] | null {
  const pieces = chess.board().flat().filter(p => p !== null);
  if (pieces.length !== 3 || chess.turn() !== 'w' || !pieces.some(p => p.type === 'r' && p.color === 'w')) return null;
  const find = (type: string, color: string) => index(pieces.find(p => p.type === type && p.color === color)!.square);
  const king = find('k', 'w');
  const rook = find('r', 'w');
  const them = find('k', 'b');
  table ??= solve();
  return chess
    .moves({ verbose: true })
    .map(m => ({ uci: toUci(m), left: table![m.piece === 'k' ? at(index(m.to), rook, them) : at(king, index(m.to), them)] }))
    .filter(m => m.left !== NEVER)
    .map(m => ({ uci: m.uci, mate: m.left / 2 + 1 }))
    .sort((a, b) => a.mate - b.mate);
}
