/* Joins the files from make-puzzles into src/puzzles.json, without near-copies.
   The first six positions of each kind are kept for the first three check-ups (src/drills.ts picks six more like them for the rest), so they are picked from the middle of the range.
   Devices remember positions by their place in this file. To add more later, add them at the end.
   Usage: node --experimental-strip-types scripts/merge-puzzles.ts <file.json>... */
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { gainOf, material } from '../src/board-facts.ts';

type Row = [fen: string, answer: string, last: string];
const MOST = 110;
/** One in four positions of "Is it safe?" has nothing in danger. */
const QUIET = 28;
const KEPT = 6;
const KINDS = ['blunder', 'safe', 'threat', 'free', 'count', 'fork', 'pin', 'mate'];
/** The rarest kinds choose first. */
const RARE_FIRST = ['fork', 'pin', 'mate', 'count', 'blunder', 'free', 'threat', 'safe'];

/** Patterns to know by heart, before the messier ones from games. */
const MATES: Row[] = [
  ['r4rk1/ppp2ppp/8/6N1/8/3Q4/PPP2PPP/R5K1 w - - 0 1', 'd3h7', ''],
  ['r1b2rk1/pppp1ppp/8/8/4Q3/3B4/PPP2PPP/6K1 w - - 0 1', 'e4h7', ''],
  ['6k1/5p1p/5PpQ/8/8/8/5PPP/6K1 w - - 0 1', 'h6g7', '']
];

const pieces = ([fen]: Row) => fen.split(' ')[0].replace(/[^a-z]/gi, '').length;

/** Neither side miles ahead, and no king out for a walk among the queens. */
function sensible([fen]: Row): boolean {
  const chess = new Chess(fen);
  if (chess.moves().some(m => m.endsWith('#'))) return Math.abs(material(chess, 'w')) <= 16;
  if (Math.abs(material(chess, 'w')) > 9) return false;
  if (!chess.board().flat().some(p => p?.type === 'q')) return true;
  return '12'.includes(chess.findPiece({ type: 'k', color: 'w' })[0][1]) && '78'.includes(chess.findPiece({ type: 'k', color: 'b' })[0][1]);
}
/** Only one capture wins a piece, so only one answer is right. */
function single([fen]: Row): boolean {
  const chess = new Chess(fen);
  return chess.moves({ verbose: true }).filter(m => m.captured && gainOf(chess, m) >= 2).length === 1;
}

const all: Record<string, Row[]> = {};
for (const path of process.argv.slice(2))
  for (const [kind, rows] of Object.entries(JSON.parse(readFileSync(path, 'utf8')) as Record<string, Row[]>)) (all[kind] ??= []).push(...rows);

const taken = new Set<string>();
/** Each board is used once, for one kind only. */
const unique = (rows: Row[]) =>
  rows.filter(row => {
    const board = row[0].split(' ')[0];
    if (taken.has(board) || !sensible(row)) return false;
    taken.add(board);
    return true;
  });
const sets = new Map(RARE_FIRST.map(kind => {
  let rows = unique(all[kind] ?? []);
  if (kind === 'free') rows = rows.filter(single);
  const none = kind === 'safe' ? unique(all.quiet ?? []).slice(0, QUIET) : [];
  rows = [...rows.slice(0, MOST - none.length), ...none];
  // Check-ups: pairs of similar difficulty, with one of each answer where there are two.
  const middle = [...rows].sort((a, b) => Math.abs(pieces(a) - 22) - Math.abs(pieces(b) - 22));
  const is = (test: (r: Row) => boolean) => middle.filter(test).slice(0, KEPT / 2);
  const two = kind === 'safe' ? (r: Row) => r[1] === 'none' : (r: Row) => r[1].endsWith('+');
  const kept = ['safe', 'blunder', 'count'].includes(kind) ? is(two).flatMap((r, i) => [is(x => !two(x))[i], r]) : middle.slice(0, KEPT);
  rows = [...kept, ...rows.filter(r => !kept.includes(r)), ...(kind === 'mate' ? MATES : [])];
  console.log(kind, rows.length);
  return [kind, rows] as const;
}));
const lines = KINDS.map(kind => `  "${kind}": [\n${sets.get(kind)!.map(r => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`);
writeFileSync(new URL('../src/puzzles.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
