/* The ideas behind strong moves that a new player can learn to spot: pins, pieces in a line, uncovered attacks and guards. All read off the board. */
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { NAME, VALUE, both, captureGain, forkTargets, hasMate, passTurn, playUci, say, toUci } from './board-facts.ts';
import type { HabitId } from './habits.ts';

export type TacticKind = 'fork' | 'threaten' | 'pin' | 'stuck' | 'skewer' | 'uncover' | 'unguard';

export interface Tactic {
  kind: TacticKind;
  habit: HabitId;
  /** Follows "It" or "This", such as "pins their knight on c6 to their king, so it can't move". */
  text: string;
  /** The pieces of theirs that it is about. */
  squares: Square[];
}

interface Lined {
  from: Square;
  front: Square;
  behind: Square;
}

const FILES = 'abcdefgh';
const STEPS: Partial<Record<PieceSymbol, number[][]>> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]]
};
STEPS.q = [...STEPS.b!, ...STEPS.r!];

/** Two enemy pieces in a row on the line of a bishop, rook or queen of `color`. */
function linedUp(chess: Chess, color: Color): Lined[] {
  const found: Lined[] = [];
  for (const piece of chess.board().flat()) {
    if (!piece || piece.color !== color) continue;
    for (const [dx, dy] of STEPS[piece.type] ?? []) {
      const met: Square[] = [];
      for (let x = FILES.indexOf(piece.square[0]) + dx, y = Number(piece.square[1]) + dy; x >= 0 && x < 8 && y >= 1 && y <= 8 && met.length < 2; x += dx, y += dy) {
        const square = (FILES[x] + y) as Square;
        const there = chess.get(square);
        if (!there) continue;
        if (there.color === color) break;
        met.push(square);
      }
      if (met.length === 2) found.push({ from: piece.square, front: met[0], behind: met[1] });
    }
  }
  return found;
}

const isPinned = (chess: Chess, { from, front, behind }: Lined): boolean => {
  const [pinner, stuck, big] = [from, front, behind].map(s => chess.get(s)!.type);
  if (stuck === 'p' || stuck === 'k') return false;
  // A bigger piece may take the attacker, but then it is lost too.
  if (big === 'k') return VALUE[stuck] > VALUE[pinner] || !chess.moves({ square: front }).length;
  // Behind a queen or rook it may still move, so it only counts when moving would cost them, and when it can't take the attacker.
  return VALUE[big] > VALUE[stuck] && VALUE[big] > VALUE[pinner] && !chess.attackers(from, chess.get(front)!.color).includes(front);
};

const isSkewer = (chess: Chess, { from, front, behind }: Lined): boolean => {
  const [attacker, first, second] = [from, front, behind].map(s => chess.get(s)!.type);
  if (second === 'p' || second === 'k' || VALUE[first] < VALUE[second] || VALUE[first] <= VALUE[attacker]) return false;
  const guards = chess.attackers(behind, chess.get(behind)!.color).filter(s => s !== front);
  return VALUE[second] > VALUE[attacker] || !guards.length;
};

/** What the move does to their pieces, if it is one of these ideas. Null when it is none, or when it only loses the piece that does it. */
export function tactic(fen: string, move: Move): Tactic | null {
  const chess = new Chess(fen);
  const position = new Chess(fen);
  playUci(position, toUci(move));
  if (position.isGameOver()) return null;
  const me = move.color;
  const them = position.turn();
  const at = (square: Square) => `their ${NAME[position.get(square)!.type]} on ${square}`;
  const safe = (square: Square) => captureGain(position, square) === 0;
  const sound = safe(move.to);
  /** Us to move again, to see what we now threaten. Null while they are in check. */
  const flipped = passTurn(position.fen());
  const next = flipped ? new Chess(flipped) : null;

  const targets = forkTargets(position, move.to);
  if (targets.length)
    return {
      kind: 'fork',
      habit: 'fork',
      text: `attacks ${both(targets, 'their')} at the same time`,
      squares: position.board().flat().filter(p => p && p.color === them && targets.includes(p.type) && position.attackers(p.square, me).includes(move.to)).map(p => p!.square)
    };

  if (sound && flipped && next && hasMate(flipped) && !hasMate(fen)) {
    const mate = next.moves({ verbose: true }).find(m => m.san.endsWith('#'))!;
    return { kind: 'threaten', habit: 'forcing', text: `threatens checkmate with ${say(mate).replace(', checkmate', '')}`, squares: [position.findPiece({ type: 'k', color: them })[0]] };
  }

  // A line that was already there, seen from another square, is nothing new.
  const known = linedUp(chess, me).map(l => l.front + l.behind);
  const lines = linedUp(position, me).filter(l => !known.includes(l.front + l.behind) && safe(l.from) && (sound || l.from === move.to));
  const worth = (square: Square) => VALUE[position.get(square)!.type];
  const skewer = lines.filter(l => isSkewer(position, l)).sort((a, b) => worth(b.behind) - worth(a.behind))[0];
  if (skewer) {
    const { front, behind } = skewer;
    const text = position.get(front)!.type === 'k' ? `gives check, with ${at(behind)} behind the king` : `attacks ${at(front)}, with ${at(behind)} behind it`;
    return { kind: 'skewer', habit: 'behind', text, squares: [front, behind] };
  }

  const uncovered = uncover(chess, position, move, safe);
  if (uncovered) return uncovered;

  const pin = lines.filter(l => isPinned(position, l)).sort((a, b) => worth(b.behind) - worth(a.behind) || worth(b.front) - worth(a.front))[0];
  if (pin) {
    const { front, behind } = pin;
    const big = NAME[position.get(behind)!.type];
    const text = big === 'king' ? `pins ${at(front)} to their king, so it can't ${position.moves({ square: front }).length ? 'get away' : 'move'}` : `pins ${at(front)} to the ${big} behind it`;
    return { kind: 'pin', habit: 'pin', text, squares: [front, behind] };
  }

  const now = (square: Square) => (next ? captureGain(next, square) : 0);
  if (sound && next) {
    const stuck = linedUp(position, me)
      .filter(l => l.from !== move.to && position.get(l.behind)!.type === 'k' && isPinned(position, l))
      .find(l => position.attackers(l.front, me).includes(move.to) && !chess.attackers(l.front, me).includes(move.from) && now(l.front) > captureGain(chess, l.front));
    if (stuck) return { kind: 'stuck', habit: 'pin', text: `attacks ${at(stuck.front)}, which is pinned to their king and can't move`, squares: [stuck.front] };
  }

  if (move.captured && move.captured !== 'p' && next) {
    const left = position
      .board()
      .flat()
      .map(p => p!)
      .filter(p => p && p.color === them && p.type !== 'p' && p.type !== 'k')
      .filter(p => chess.attackers(p.square, them).includes(move.to) && !captureGain(chess, p.square) && now(p.square) >= 2)
      // It must still be there to win after they take back.
      .filter(p => position.moves({ verbose: true }).filter(m => m.to === move.to).every(m => {
        position.move(m.san);
        const wins = captureGain(position, p.square) >= 2;
        position.undo();
        return wins;
      }))
      .sort((a, b) => VALUE[b.type] - VALUE[a.type])[0];
    if (left) return { kind: 'unguard', habit: 'behind', text: `takes the ${NAME[move.captured]} that guarded ${at(left.square)}`, squares: [left.square] };
  }
  return null;
}

/** The move steps off the line of a bishop, rook or queen, which now attacks something worth having. */
function uncover(chess: Chess, position: Chess, move: Move, safe: (square: Square) => boolean): Tactic | null {
  const me = move.color;
  const them = position.turn();
  const found: { from: Square; to: Square }[] = [];
  for (const target of position.board().flat()) {
    if (!target || target.color !== them || target.type === 'p') continue;
    for (const from of position.attackers(target.square, me)) {
      const { type } = position.get(from)!;
      if (from === move.to || !'brq'.includes(type) || chess.attackers(target.square, me).includes(from)) continue;
      const loose = !position.attackers(target.square, them).length;
      if ((target.type === 'k' || VALUE[target.type] > VALUE[type] || loose) && safe(from)) found.push({ from, to: target.square });
    }
  }
  // Castling brings the rook out: nothing was uncovered.
  if (!found.length || move.isKingsideCastle() || move.isQueensideCastle()) return null;
  const type = (square: Square) => position.get(square)!.type;
  const { from, to } = found.sort((a, b) => VALUE[type(b.to)] - VALUE[type(a.to)])[0];
  if (type(to) !== 'k') return { kind: 'uncover', habit: 'behind', text: `uncovers your ${NAME[type(from)]}'s attack on their ${NAME[type(to)]} on ${to}`, squares: [to] };
  const mine = VALUE[move.promotion ?? move.piece];
  const other = position
    .board()
    .flat()
    .filter(p => p && p.color === them && p.type !== 'p' && p.type !== 'k' && position.attackers(p.square, me).includes(move.to))
    .map(p => p!)
    .filter(p => safe(move.to) && (VALUE[p.type] > mine || !position.attackers(p.square, them).length))
    .sort((a, b) => VALUE[b.type] - VALUE[a.type])[0];
  return {
    kind: 'uncover',
    habit: 'behind',
    text: `uncovers a check from your ${NAME[type(from)]}${other ? `, while your ${NAME[type(move.to)]} attacks their ${NAME[other.type]} on ${other.square}` : ''}`,
    squares: other ? [to, other.square] : [to]
  };
}
