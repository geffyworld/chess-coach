/* The board on screen: pieces, arrows, legal moves, and choosing what a pawn turns into. */
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Dests, Key } from '@lichess-org/chessground/types';
import { Chess, type Color, type PieceSymbol } from 'chess.js';
import { NAME } from './board-facts.ts';
import { cap } from './ui.ts';

export interface Arrow {
  move: string;
  color: 'red' | 'green' | 'blue';
}

export interface BoardState {
  fen: string;
  side: Color;
  last?: string;
  /** The side to move may play. */
  open?: boolean;
  arrows?: Arrow[];
  /** Squares to ring. */
  rings?: { square: string; color: 'red' | 'green' }[];
}

export class Board {
  private ground: Api;
  private promo: HTMLElement;
  private state: BoardState | null = null;
  private onMove: (uci: string) => void;

  constructor(box: HTMLElement, { onMove = () => {}, onTap, still = false }: { still?: boolean; onMove?: (uci: string) => void; onTap?: (square: string) => void } = {}) {
    this.onMove = onMove;
    box.innerHTML = '<div class="board"></div><div class="promo" hidden></div>';
    this.promo = box.querySelector<HTMLElement>('.promo')!;
    const surface = box.querySelector<HTMLElement>('.board')!;
    this.ground = Chessground(surface, {
      viewOnly: still,
      highlight: { lastMove: true, check: true },
      animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220 },
      premovable: { enabled: false },
      drawable: { enabled: false },
      movable: { showDests: true, events: { after: (from, to) => this.moved(from, to) } }
    });
    if (onTap)
    {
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
    this.ground.set({
      fen: state.fen,
      orientation: state.side === 'w' ? 'white' : 'black',
      turnColor: color,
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

  private moved(from: string, to: string): void {
    const promotes = new Chess(this.state!.fen).moves({ verbose: true }).some(m => m.from === from && m.to === to && m.promotion);
    if (!promotes) return this.onMove(from + to);
    this.promo.innerHTML = `<p>Turn your pawn into</p>${(['q', 'n', 'r', 'b'] as PieceSymbol[])
      .map(p => `<button class="btn ${p === 'q' ? 'main' : 'plain'}" data-piece="${p}">${cap(NAME[p])}</button>`)
      .join('')}<button class="btn plain" data-piece="">Cancel</button>`;
    this.promo.hidden = false;
    this.promo.onclick = event => {
      const piece = (event.target as HTMLElement).closest<HTMLElement>('[data-piece]')?.dataset.piece;
      if (piece === undefined) return;
      this.promo.hidden = true;
      if (!piece) return this.set(this.state!);
      this.onMove(from + to + piece);
    };
  }
}
