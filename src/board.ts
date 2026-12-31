/* The board on screen: pieces, arrows, legal moves, choosing what a pawn turns into, and playing from a keyboard. */
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Dests, Key } from '@lichess-org/chessground/types';
import { Chess, type Color, type PieceSymbol } from 'chess.js';
import { NAME } from './board-facts.ts';
import { moveTime, pieceSrc } from './look.ts';
import { calm, cap } from './ui.ts';

export type Ink = 'red' | 'green' | 'blue' | 'amber';
export interface Arrow {
  move: string;
  color: Ink;
}

export interface BoardState {
  fen: string;
  side: Color;
  last?: string;
  /** The side to move may play. */
  open?: boolean;
  arrows?: Arrow[];
  /** Squares to ring. */
  rings?: { square: string; color: Ink }[];
  /** Their king, and the squares it could step to. */
  hunt?: { king: string; out: string[] };
  /** Shows where the piece on this square may go, as if it were picked up. */
  held?: string;
  /** The pieces must arrive within this many milliseconds. */
  within?: number;
}

interface Options {
  /** Only a picture. */
  still?: boolean;
  onMove?: (uci: string) => void;
  onTap?: (square: string) => void;
}

const brush = (key: string, color: string) => ({ key, color, opacity: 0.85, lineWidth: 11 });
const BRUSHES = { red: brush('r', '#c9401b'), green: brush('g', '#1d7a55'), blue: brush('b', '#2456e6'), amber: brush('y', '#c27a08'), yellow: brush('y', '#c27a08') };
const STEP: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

/** More squares than this change only when a new position is set up, not when a move is played. */
const ONE_MOVE = 6;
const squares = (fen: string) => fen.split(' ')[0].replace(/\d/g, n => '.'.repeat(Number(n))).replace(/\//g, '');

/** The class of each square of a hunt. Squares side by side share one line, so each side with a marked neighbour is named. */
export function huntMarks({ king, out }: NonNullable<BoardState['hunt']>, side: Color): Map<string, string> {
  const all = [king, ...out];
  const flip = side === 'w' ? 1 : -1;
  const sides: [name: string, file: number, rank: number][] = [['l', -flip, 0], ['r', flip, 0], ['t', 0, flip], ['b', 0, -flip]];
  return new Map(
    all.map(square => {
      const joined = sides.filter(([, file, rank]) => all.includes(String.fromCharCode(square.charCodeAt(0) + file) + (Number(square[1]) + rank)));
      const kind = square !== king ? 'way-out' : out.length ? 'hunted' : 'hunted trapped';
      return [square, [kind, ...joined.map(([name]) => `join-${name}`)].join(' ')];
    })
  );
}

export class Board {
  private ground: Api;
  private box: HTMLElement;
  private promo: HTMLElement;
  private state: BoardState | null = null;
  private onMove: (uci: string) => void;
  private onTap?: (square: string) => void;
  /** The square the keyboard is on. */
  private at = 'e2';

  constructor(box: HTMLElement, { onMove = () => {}, onTap, still = false }: Options = {}) {
    this.box = box;
    this.onMove = onMove;
    this.onTap = onTap;
    box.innerHTML = '<div class="board" aria-hidden="true"></div><i class="cursor" hidden></i><p class="heard" aria-live="assertive"></p><div class="promo" hidden></div>';
    this.promo = box.querySelector<HTMLElement>('.promo')!;
    const surface = box.querySelector<HTMLElement>('.board')!;
    this.ground = Chessground(surface, {
      viewOnly: still,
      highlight: { lastMove: true, check: true },
      animation: { duration: calm() ? 0 : moveTime() },
      premovable: { enabled: false },
      drawable: { enabled: false, brushes: BRUSHES as never },
      movable: { showDests: true, events: { after: (from, to) => this.moved(from, to) } }
    });
    if (still) return;
    box.tabIndex = 0;
    box.setAttribute('role', 'application');
    box.setAttribute('aria-label', 'Chess board. Arrow keys move, Enter picks.');
    box.addEventListener('keydown', event => this.key(event));
    box.addEventListener('blur', () => (this.cursor.hidden = true));
    if (onTap) {
      // Not 'click': chessground cancels the touch on a piece, so touch screens never send one.
      const at = (event: PointerEvent) => this.ground.getKeyAtDomPos([event.clientX, event.clientY]);
      let from: string | undefined;
      surface.addEventListener('pointerdown', event => (from = at(event)));
      surface.addEventListener('pointercancel', () => (from = undefined));
      surface.addEventListener('pointerup', event => {
        if (from && at(event) === from) onTap(from);
        from = undefined;
      });
    }
  }

  /** A piece is picked up or being dragged. */
  get busy(): boolean {
    return !!this.ground.state.selected || !!this.ground.state.draggable.current || !this.promo.hidden;
  }

  set(state: BoardState): void {
    // A late hint must not take away the choice of what a pawn turns into.
    const choosing = !this.promo.hidden && state.open && state.fen === this.state?.fen;
    this.state = state;
    if (choosing) return;
    this.promo.hidden = true;
    const chess = new Chess(state.fen);
    const color = chess.turn() === 'w' ? 'white' : 'black';
    const dests: Dests = new Map();
    if (state.open) for (const m of chess.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
    const custom = new Map<Key, string>();
    if (state.hunt) for (const [square, name] of huntMarks(state.hunt, state.side)) custom.set(square as Key, name);
    if (state.held) {
      custom.set(state.held as Key, 'selected');
      for (const m of chess.moves({ square: state.held as never, verbose: true })) custom.set(m.to, m.captured ? 'move-dest oc' : 'move-dest');
    }
    const now = squares(this.ground.getFen());
    const jump = [...squares(state.fen)].filter((piece, i) => piece !== now[i]).length > ONE_MOVE;
    if (jump) {
      this.box.classList.add('swap');
      setTimeout(() => this.box.classList.remove('swap'), 220);
    }
    this.ground.set({
      animation: { enabled: !jump, duration: calm() ? 0 : Math.min(moveTime(), state.within ?? Infinity) },
      fen: state.fen,
      orientation: state.side === 'w' ? 'white' : 'black',
      turnColor: color,
      highlight: { custom: custom },
      check: chess.isCheck(),
      lastMove: state.last ? [state.last.slice(0, 2) as Key, state.last.slice(2, 4) as Key] : [],
      selectable: { enabled: !!state.open },
      movable: { free: false, color: state.open ? color : undefined, dests }
    });
    if (!state.open) this.ground.selectSquare(null);
    this.ground.setAutoShapes([
      ...(state.arrows ?? []).map(({ move, color }): DrawShape => ({ orig: move.slice(0, 2) as Key, dest: move.slice(2, 4) as Key, brush: color })),
      ...(state.rings ?? []).map(({ square, color }): DrawShape => ({ orig: square as Key, brush: color }))
    ]);
  }

  close(): void {
    this.ground.destroy();
  }

  private get cursor(): HTMLElement {
    return this.box.querySelector<HTMLElement>('.cursor')!;
  }

  private key(event: KeyboardEvent): void {
    if (!this.promo.hidden) {
      if (event.key === 'Escape') this.cancel();
      return;
    }
    const step = STEP[event.key];
    if (step) {
      const flip = this.state?.side === 'b' ? -1 : 1;
      const file = this.at.charCodeAt(0) - 97 + step[0] * flip;
      const rank = Number(this.at[1]) + step[1] * flip;
      if (file >= 0 && file < 8 && rank >= 1 && rank <= 8) this.at = String.fromCharCode(97 + file) + rank;
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (this.state?.open) this.ground.selectSquare(this.at as Key);
      else this.onTap?.(this.at);
    } else if (event.key === 'Escape') this.ground.selectSquare(null);
    else return;
    event.preventDefault();
    this.point();
  }

  /** Shows and says the square the keyboard is on. */
  private point(): void {
    const { side, fen, hunt } = this.state!;
    const file = this.at.charCodeAt(0) - 97;
    const rank = Number(this.at[1]) - 1;
    this.cursor.hidden = false;
    this.cursor.style.left = `${(side === 'w' ? file : 7 - file) * 12.5}%`;
    this.cursor.style.top = `${(side === 'w' ? 7 - rank : rank) * 12.5}%`;
    const piece = new Chess(fen).get(this.at as never);
    const held = this.ground.state.selected === this.at ? ', picked up' : '';
    this.box.querySelector('.heard')!.textContent = `${this.at}, ${piece ? `${piece.color === 'w' ? 'white' : 'black'} ${NAME[piece.type]}` : 'empty'}${held}${hunt?.out.includes(this.at) ? ', their king can go here' : ''}`;
  }

  private cancel(): void {
    this.promo.hidden = true;
    this.set(this.state!);
    this.box.focus({ preventScroll: true });
  }

  private moved(from: string, to: string): void {
    const { fen, side } = this.state!;
    const chess = new Chess(fen);
    const promotes = chess.moves({ verbose: true }).some(m => m.from === from && m.to === to && m.promotion);
    if (!promotes) return this.onMove(from + to);
    this.promo.innerHTML = `<div role="dialog" aria-label="Turn your pawn into"><p>Turn your pawn into</p>${(['q', 'r', 'b', 'n'] as PieceSymbol[])
      .map(p => `<button class="pick" data-piece="${p}"><img src="${pieceSrc(side + p)}" alt="">${cap(NAME[p])}</button>`)
      .join('')}</div>`;
    this.promo.hidden = false;
    this.promo.querySelector('button')!.focus({ preventScroll: true });
    this.promo.onclick = event => {
      const target = event.target as HTMLElement;
      const piece = target.closest<HTMLElement>('[data-piece]')?.dataset.piece;
      if (piece) {
        this.promo.hidden = true;
        this.box.focus({ preventScroll: true });
        this.onMove(from + to + piece);
      } else if (!target.closest('[role=dialog]')) this.cancel();
    };
  }
}
