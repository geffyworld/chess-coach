/* King and rook, queen or pawn (White) against king (Black), solved exactly by working backwards from every win. Built when first asked for. */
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
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
/** The squares in each direction, nearest first. */
const lines = (ways: number[][]): number[][][] => Array.from({ length: 64 }, (_, s) =>
  ways.map(([dx, dy]) => {
    const line: number[] = [];
    for (let x = (s & 7) + dx, y = (s >> 3) + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) line.push(x + 8 * y);
    return line;
  })
);
const near = (a: number, b: number) => Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1;

/** The rook or queen covers `square`, unless White's own king is in the way. */
function covers(rook: number, square: number, king: number, queen: boolean): boolean {
  if (rook === square) return false;
  if (queen) {
    const dx = (square & 7) - (rook & 7);
    const dy = (square >> 3) - (rook >> 3);
    if (Math.abs(dx) === Math.abs(dy)) {
      const step = Math.sign(dx) + 8 * Math.sign(dy);
      for (let s = rook + step; s !== square; s += step) if (s === king) return false;
      return true;
    }
  }
  if ((rook & 7) === (square & 7)) return !((king & 7) === (rook & 7) && king > rook !== king > square);
  if (rook >> 3 === square >> 3) return !(king >> 3 === rook >> 3 && king > rook !== king > square);
  return false;
}

/** For every position with Black to move: how many half-moves until checkmate, or NEVER. */
function solve(queen: boolean): Uint8Array {
  const LINES = lines(queen ? [...STRAIGHT, ...DIAGONAL] : STRAIGHT);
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
        for (const to of STEPS[b]) if (!near(k, to) && !covers(r, to, k, queen)) moves += to === r ? 100 : 1; // taking the rook never loses
        open[at(k, r, b)] = moves;
        if (!moves && covers(r, b, k, queen)) {
          black[at(k, r, b)] = 0;
          front.push(at(k, r, b));
        }
      }
  for (let depth = 1; front.length; depth += 2) {
    const won: number[] = [];
    // White could have come from here, if their king was not in check there.
    const mark = (k: number, r: number, b: number) => {
      const id = at(k, r, b);
      if (white[id] !== NEVER || k === r || near(k, b) || covers(r, b, k, queen)) return;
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

const tables: Partial<Record<'r' | 'q', Uint8Array>> = {};

/** Every winning move for White with king and rook, or king and queen, against king, with the number of moves to checkmate. Null for any other position. */
export function exactWins(chess: Chess): { uci: string; mate: number }[] | null {
  const pieces = chess.board().flat().filter(p => p !== null);
  const type = pieces.find(p => p.color === 'w' && (p.type === 'r' || p.type === 'q'))?.type as 'r' | 'q' | undefined;
  if (pieces.length !== 3 || chess.turn() !== 'w' || !type) return null;
  const find = (type: string, color: string) => index(pieces.find(p => p.type === type && p.color === color)!.square);
  const king = find('k', 'w');
  const rook = find(type, 'w');
  const them = find('k', 'b');
  const table = (tables[type] ??= solve(type === 'q'));
  return chess
    .moves({ verbose: true })
    .map(m => ({ uci: toUci(m), left: table[m.piece === 'k' ? at(index(m.to), rook, them) : at(king, index(m.to), them)] }))
    .filter(m => m.left !== NEVER)
    .map(m => ({ uci: m.uci, mate: m.left / 2 + 1 }))
    .sort((a, b) => a.mate - b.mate);
}

/** King and pawn on one file: for each pawn square from the second row up, half-moves until it queens safely with Black to move, or NEVER. */
function solvePawn(file: number): Uint8Array[] {
  const rows: Uint8Array[] = [];
  const spot = (k: number, b: number) => (k << 6) | b;
  for (let row = 6; row >= 1; row--) {
    const p = file + 8 * row;
    const black = new Uint8Array(1 << 12).fill(NEVER);
    const white = new Uint8Array(1 << 12).fill(NEVER);
    const guarded = (s: number) => s >> 3 === row + 1 && Math.abs((s & 7) - file) === 1;
    const push = (k: number, b: number): number => {
      const one = p + 8;
      if (one === k || one === b) return NEVER;
      if (row === 6) return near(b, one) && !near(k, one) ? NEVER : 0;
      const left = rows[row + 1][spot(k, b)];
      const two = p + 16;
      return row === 1 && two !== k && two !== b ? Math.min(left, rows[3][spot(k, b)]) : left;
    };
    for (let changed = true, depth = 1; changed || depth < 60; depth += 2) {
      changed = false;
      for (let k = 0; k < 64; k++)
        for (let b = 0; b < 64; b++) {
          if (k === p || b === p || near(k, b) || white[spot(k, b)] !== NEVER || guarded(b)) continue;
          if (push(k, b) < depth || STEPS[k].some(to => to !== p && !near(to, b) && black[spot(to, b)] < depth)) {
            white[spot(k, b)] = depth;
            changed = true;
          }
        }
      for (let k = 0; k < 64; k++)
        for (let b = 0; b < 64; b++) {
          if (k === p || b === p || near(k, b) || black[spot(k, b)] !== NEVER) continue;
          const to = STEPS[b].filter(s => !near(k, s) && !guarded(s));
          // No legal move is stalemate, and taking the pawn is a draw.
          if (to.length && to.every(s => s !== p && white[spot(k, s)] <= depth)) {
            black[spot(k, b)] = depth + 1;
            changed = true;
          }
        }
    }
    rows[row] = black;
  }
  return rows;
}

const pawns: Uint8Array[][] = [];

/** Every winning move for White with king and pawn against king, with the number of moves until it queens. Null for any other position. */
export function pawnWins(chess: Chess): { uci: string; queens: number }[] | null {
  const pieces = chess.board().flat().filter(p => p !== null);
  const pawn = pieces.find(p => p.type === 'p' && p.color === 'w');
  if (pieces.length !== 3 || chess.turn() !== 'w' || !pawn) return null;
  const king = index(pieces.find(p => p.type === 'k' && p.color === 'w')!.square);
  const them = index(pieces.find(p => p.color === 'b')!.square);
  const from = index(pawn.square);
  const rows = (pawns[from & 7] ??= solvePawn(from & 7));
  const left = (m: { piece: string; to: string; promotion?: string }) => {
    const to = index(m.to);
    if (m.piece === 'k') return rows[from >> 3][(to << 6) | them];
    if (!m.promotion) return rows[to >> 3][(king << 6) | them];
    return m.promotion === 'q' && !(near(them, to) && !near(king, to)) ? 0 : NEVER;
  };
  return chess
    .moves({ verbose: true })
    .map(m => ({ uci: toUci(m), queens: left(m) }))
    .filter(m => m.queens !== NEVER)
    .map(m => ({ uci: m.uci, queens: m.queens / 2 + 1 }))
    .sort((a, b) => a.queens - b.queens);
}
