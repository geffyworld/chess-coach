/* Won positions to play out: you are White, and only the finish is left to find. */
import { Chess, type Square } from 'chess.js';
import type { Line } from './engine.ts';
import { playUci, prizes, toUci } from './board-facts.ts';
import { reasonFor } from './reasons.ts';
import { exactWins, pawnWins } from './endings.ts';

export type FinishGoal = 'mate' | 'promote' | 'win';

export interface Finish {
  id: string;
  name: string;
  /** You are White, and it is your move. */
  fen: string;
  goal: FinishGoal;
  /** Moves you may use. */
  limit: number;
  /** Moves that perfect play needs, when known. */
  par?: number;
  /** Who defends: an entry of LEVELS, or null for Stockfish at full strength. */
  level: number | null;
  /** The line to remember. */
  line: string;
}

export const FINISHES: Finish[] = [
  { id: 'two-rooks', name: 'Two rooks', fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1', goal: 'mate', limit: 20, par: 8, level: null, line: 'Take turns, one row at a time' },
  { id: 'queen', name: 'King and queen', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'mate', limit: 25, par: 7, level: null, line: 'Trap him, walk your king up, finish' },
  { id: 'rook', name: 'King and rook', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', limit: 50, level: null, line: 'Shrink the box' },
  { id: 'pawn', name: 'King and pawn', fen: '4k3/8/8/8/8/4K3/4P3/8 w - - 0 1', goal: 'promote', limit: 40, level: null, line: 'King first, then the pawn' },
  { id: 'extra-rook', name: 'Extra rook', fen: '5k2/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 1', goal: 'win', limit: 60, level: null, line: 'King up, pawns go' },
  { id: 'queen-up', name: 'Queen up', fen: 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', goal: 'win', limit: 80, level: 3, line: 'Up pieces? Swap pieces' },
  { id: 'rook-up', name: 'Rook up', fen: '1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1', goal: 'win', limit: 80, level: 3, line: 'Up pieces? Swap pieces' },
  { id: 'knight-up', name: 'Knight up', fen: 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', goal: 'win', limit: 80, level: 1, line: 'Up pieces? Swap pieces' }
];

/** 'done' once the goal is reached, 'failed' once it can't be. `used` counts your moves. Ask on your turn or when the game is over. */
export function finishState(finish: Finish, chess: Chess, used: number): 'on' | 'done' | 'failed' {
  if (chess.isCheckmate()) return chess.turn() === 'b' ? 'done' : 'failed';
  if (chess.isGameOver()) return 'failed';
  const mine = chess.board().flat().filter(p => p?.color === 'w');
  if (finish.goal === 'promote' && chess.turn() === 'w') {
    if (mine.some(p => p!.type === 'q' || p!.type === 'r')) return 'done';
    if (!mine.some(p => p!.type === 'p')) return 'failed';
  }
  return used >= finish.limit && chess.turn() === 'w' ? 'failed' : 'on';
}

/** Why it can't be won any more, in one line. */
export function failReason(finish: Finish, chess: Chess): string {
  if (chess.isCheckmate()) return 'They gave checkmate.';
  if (chess.isStalemate()) return 'Stalemate. Their king had no move and was not in check, so the game is a draw.';
  if (chess.isInsufficientMaterial()) return 'Not enough pieces are left to give checkmate, so the game is a draw.';
  if (chess.isDrawByFiftyMoves()) return 'Fifty moves passed without a capture or a pawn move, so the game is a draw.';
  if (chess.isThreefoldRepetition()) return 'The same position came up three times, so the game is a draw.';
  if (finish.goal === 'promote' && !chess.findPiece({ type: 'p', color: 'w' }).length) return 'The pawn is gone.';
  return `That was ${finish.limit} moves. Try to do it in fewer.`;
}

/** True if this move would throw the win away by stalemate. Worth a warning before it is played. */
export function stalemates(chess: Chess, uci: string): boolean {
  playUci(chess, uci);
  const draw = chess.isStalemate();
  chess.undo();
  return draw;
}

/** The squares their king could ever walk to if White stood still. White's own pieces are walls. */
function roam(chess: Chess): number {
  const board = new Chess(chess.fen());
  const start = board.findPiece({ type: 'k', color: 'b' })[0];
  board.remove(start); // a king can't hide behind itself on a line
  const seen = new Set<string>([start]);
  const queue: string[] = [start];
  for (const from of queue)
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1]) {
        const square = String.fromCharCode(from.charCodeAt(0) + dx) + (Number(from[1]) + dy);
        if (!/^[a-h][1-8]$/.test(square) || seen.has(square) || board.get(square as Square)?.color === 'w' || board.attackers(square as Square, 'w').length) continue;
        seen.add(square);
        queue.push(square);
      }
  return seen.size;
}

const kings = (chess: Chess) => (['w', 'b'] as const).map(color => chess.findPiece({ type: 'k', color })[0]);
const steps = (a: string, b: string) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])));

/** How far a position is along the method: small room for their king, and your own king close. */
const progress = (chess: Chess) => roam(chess) + steps(...(kings(chess) as [Square, Square])) * 1.5;

/** What a move in a won ending does, read off the board. */
function whatItDoes(fen: string, uci: string): string | null {
  const chess = new Chess(fen);
  const roomBefore = roam(chess);
  const apart = steps(...(kings(chess) as [Square, Square]));
  const move = playUci(chess, uci);
  if (chess.isCheckmate()) return 'It is checkmate.';
  const [mine, theirs] = kings(chess);
  const room = roam(chess);
  if (move.promotion) return 'The pawn becomes a queen.';
  const pawn = chess.findPiece({ type: 'p', color: 'w' })[0];
  const alone = chess.findPiece({ type: 'r', color: 'w' }).length === 1 && !pawn && !chess.findPiece({ type: 'q', color: 'w' }).length;
  if (alone && !(move.piece === 'k' && steps(mine, theirs) < apart)) {
    const reason = rookReason(fen, chess, roomBefore, room);
    if (reason) return reason;
  }
  if (move.piece === 'k') {
    if (mine[0] === theirs[0] && Math.abs(Number(mine[1]) - Number(theirs[1])) === 2) return 'Your kings face each other, and their king has to give way.';
    if (pawn && steps(mine, pawn[0] + '8') === 1 && steps(move.from, pawn[0] + '8') > 1) return `Your king guards ${pawn[0]}8, where the pawn will become a queen.`;
    if (pawn && Number(mine[1]) > Number(pawn[1]) && Number(move.from[1]) <= Number(pawn[1]) && steps(mine, pawn) <= 2) return 'Your king goes in front and clears the way for the pawn.';
    if (steps(mine, theirs) < apart) return 'Your king comes closer to help.';
    return null;
  }
  if (move.piece === 'p') return chess.attackers(move.to, 'b').length && !chess.attackers(move.to, 'w').length ? null : 'The pawn takes a safe step towards the last row.';
  const other = chess.findPiece({ type: 'r', color: 'w' }).find(s => s !== move.to);
  if (chess.isCheck()) {
    const rows = chess.moves({ verbose: true }).map(m => Number(m.to[1]));
    if (rows.length && rows.every(r => r > Number(theirs[1]))) return 'Check. Their king has to step back towards the edge.';
  }
  if (other && move.piece === 'r' && steps(move.from, theirs) <= 1 && steps(move.to, theirs) > 1) return 'Their king was next to the rook. Now the rook is safely away.';
  if (other && move.piece === 'r' && Math.abs(Number(move.to[1]) - Number(theirs[1])) === 1 && move.from[1] !== move.to[1]) return `The rook holds row ${move.to[1]}, so their king can't cross it.`;
  if (room < roomBefore) return room === 1 ? 'Their king has no square to step to now, so look for the check.' : `It shrinks the box: their king has ${room} squares to walk on, down from ${roomBefore}.`;
  return null;
}

/** King and rook against king: what a move does beyond a smaller box. */
function rookReason(fen: string, chess: Chess, roomBefore: number, room: number): string | null {
  const before = new Chess(fen);
  const move = before.moves({ verbose: true }).find(m => m.after === chess.fen())!;
  const [mine, theirs] = kings(chess);
  const rook = chess.findPiece({ type: 'r', color: 'w' })[0];
  const answers = chess.moves({ verbose: true });
  const edge = (s: string) => Math.min('abcdefgh'.indexOf(s[0]), 7 - 'abcdefgh'.indexOf(s[0]), Number(s[1]) - 1, 8 - Number(s[1]));
  const chased = before.attackers(move.from, 'b').length > 0;
  if (chess.isCheck()) return answers.length && answers.every(m => edge(m.to) < edge(theirs)) ? 'Check. Their king has to step back towards the edge.' : room < roomBefore ? null : 'Check. Their king has to leave this row or file.'.replace('row or file', rook[1] === theirs[1] ? 'row' : 'file');
  if (move.piece === 'r' && room < roomBefore) return null;
  if (move.piece === 'r' && chased && steps(rook, theirs) > 1) return 'Their king was next to the rook. Now the rook is safely away.';
  if (answers.length === 1) return `Their king has only one move, to ${answers[0].to}.`;
  if (move.piece === 'k' && steps(mine, rook) === 1 && steps(move.from, rook) > 1) return 'Your king guards the rook, so their king can never take it.';
  if (move.piece === 'r' && room === roomBefore) return 'This keeps the box the same size. Now it is their turn, and their king has to move.';
  return null;
}

/** Two rooks against a king: one holds a row, the other gives check on the next one. Null when the pieces don't fit the method. */
function ladder(chess: Chess): string | null {
  const theirs = kings(chess)[1];
  const rooks = chess.findPiece({ type: 'r', color: 'w' });
  if (rooks.length !== 2) return null;
  const row = Number(theirs[1]);
  // Drive the king away from the side where both rooks are.
  const up = rooks.every(r => Number(r[1]) < row) ? 1 : rooks.every(r => Number(r[1]) > row) ? -1 : 0;
  const wall = rooks.find(r => Math.abs(Number(r[1]) - row) === 1);
  if (!up) return null;
  const legal = chess.moves({ verbose: true }).filter(m => m.piece === 'r' && steps(m.to, theirs) > 1);
  const far = (list: typeof legal) => list.sort((a, b) => steps(b.to[0] + '1', theirs[0] + '1') - steps(a.to[0] + '1', theirs[0] + '1'))[0];
  const chased = rooks.find(r => steps(r, theirs) <= 1);
  const free = rooks.find(r => r !== chased)!;
  if (chased) {
    const away = far(legal.filter(m => m.from === chased && m.to[1] === chased[1] && m.to[0] !== free[0]));
    return away ? toUci(away) : null;
  }
  // The rook that is further back does the work: check if the row behind their king is held, otherwise hold it.
  const back = wall ? rooks.find(r => r !== wall)! : [...rooks].sort((a, b) => (Number(a[1]) - Number(b[1])) * up)[0];
  const goal = String(wall ? row : row - up);
  const climb = legal.find(m => m.from === back && m.to[1] === goal);
  if (climb) return toUci(climb);
  const aside = far(legal.filter(m => m.from === back && m.to[1] === back[1] && m.to[0] !== rooks.find(r => r !== back)![0]));
  return aside ? toUci(aside) : null;
}

/** King and pawn: the king goes first, and the pawn follows once it can't be stopped or the king can do no more. */
function lead(fen: string, uci: string): number {
  const chess = new Chess(fen);
  playUci(chess, uci);
  const pawn = chess.findPiece({ type: 'p', color: 'w' })[0];
  if (!pawn) return 1000;
  const [mine, theirs] = kings(chess);
  const togo = 8 - Number(pawn[1]);
  // It is their move: outside this square their king can't catch the pawn.
  const runs = steps(theirs, pawn[0] + '8') > togo + 1 && !(mine[0] === pawn[0] && mine[1] > pawn[1]);
  const facing = mine[0] === theirs[0] && Number(theirs[1]) - Number(mine[1]) === 2;
  return (runs ? 100 : 0) - togo * (runs ? 5 : 1) + 2 * Math.min(6, Number(mine[1])) - 1.5 * Math.abs(mine.charCodeAt(0) - pawn.charCodeAt(0)) + (facing ? 2 : 0);
}

/** How many moves slower than the fastest win a move of the method may be. */
const PATIENCE = 4;

/** King and rook: of the quickest wins, the one that leaves their king the smallest box, and can be explained. Each one brings checkmate closer, so no position comes back. */
function shrink(chess: Chess, wins: { uci: string; mate: number }[]): { uci: string; reason: string | null } {
  const fen = chess.fen();
  const rated = wins
    .filter(w => w.mate === wins[0].mate)
    .map(({ uci }) => {
      const board = new Chess(fen);
      playUci(board, uci);
      const reason = whatItDoes(fen, uci);
      return { uci, reason, score: progress(board) + (reason ? 0 : 100) };
    });
  return rated.reduce((a, b) => (b.score < a.score ? b : a));
}

/** At most this many squares for their king counts as a box: for the queen, and for a rook that holds the row next to it. */
const BOX = { queen: 16, rook: 32 };

/** Which of the three steps of the queen or rook ending you are at: 0 build the box, 1 bring your king and shrink it, 2 finish at the edge. Ask on your turn. */
export function stepOf(finish: Finish, chess: Chess): 0 | 1 | 2 {
  const [mine, theirs] = kings(chess);
  const room = roam(chess);
  if (/[ah]|[18]/.test(theirs) && room <= 8 && steps(mine, theirs) <= 3) return 2;
  return room > (finish.id === 'queen' ? BOX.queen : BOX.rook) ? 0 : 1;
}

/** Your own king covers squares too, and gives a few back as it walks. */
const SLACK = 3;

/** Their king got clearly more room from your move. `before` is the position you moved in, `after` the one it led to. Never true of a quickest win with king and rook. */
export function letOut(before: Chess, after: Chess): boolean {
  if (after.isGameOver() || roam(after) <= roam(before) + SLACK) return false;
  const wins = exactWins(before);
  const mate = wins?.find(w => placed(before, w.uci) === placed(after))?.mate;
  return !mate || mate > wins![0].mate;
}
function placed(chess: Chess, uci?: string): string {
  const board = new Chess(chess.fen());
  if (uci) playUci(board, uci);
  return board.fen().split(' ')[0];
}

/** A move that follows the method being taught, chosen from Stockfish's near-fastest wins, and what it does. */
export function teachingMove(finish: Finish, chess: Chess, lines: Line[]): { uci: string; reason: string | null } {
  const exact = finish.goal === 'mate' ? exactWins(chess) : null;
  if (exact?.length) return shrink(chess, exact);
  const pawn = finish.goal === 'promote' ? pawnWins(chess) : null;
  if (pawn?.length) {
    const soon = pawn.filter(m => m.queens === pawn[0].queens);
    const { uci } = soon.reduce((a, b) => (lead(chess.fen(), b.uci) > lead(chess.fen(), a.uci) ? b : a));
    return { uci, reason: whatItDoes(chess.fen(), uci) };
  }
  // A slow device may not see far. Never teach a move that stalemates or leaves a piece to be taken.
  const sound = lines.filter(({ pv }) => {
    const board = new Chess(chess.fen());
    playUci(board, pv[0]);
    return board.isCheckmate() || (!board.isStalemate() && !prizes(board).length);
  });
  if (sound.length) lines = sound;
  const best = lines[0];
  const fen = chess.fen();
  let uci = best.pv[0];
  const method = finish.id === 'two-rooks' && best.mate !== 1 ? ladder(chess) : null;
  if (method) uci = method;
  else if (finish.goal === 'promote') {
    const won = lines.filter(l => l.mate !== null ? l.mate > 0 : l.cp >= 200 && l.cp >= best.cp / 2);
    if (won.length) uci = won.reduce((a, b) => (lead(fen, b.pv[0]) > lead(fen, a.pv[0]) ? b : a)).pv[0];
  } else if (finish.goal === 'mate' && best.mate !== null && best.mate > 2) {
    const after = (line: Line) => {
      const board = new Chess(fen);
      playUci(board, line.pv[0]);
      return progress(board) + line.mate!;
    };
    const near = lines.filter(l => l.mate !== null && l.mate > 0 && l.mate <= best.mate! + PATIENCE);
    uci = near.reduce((a, b) => (after(b) < after(a) ? b : a)).pv[0];
  }
  return { uci, reason: finish.goal === 'win' ? (reasonFor(fen, uci, true)?.text ?? null) : whatItDoes(fen, uci) };
}
