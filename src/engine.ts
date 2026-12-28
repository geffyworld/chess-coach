/* Talks to Stockfish in its own language, UCI. Searches run one at a time, in order. */

export interface Line {
  /** Moves in UCI form, such as e2e4, starting with the side to move. */
  pv: string[];
  /** Hundredths of a pawn for the side to move. Checkmates are mapped far outside the normal range. */
  cp: number;
  /** Moves until checkmate: positive if the side to move wins, negative if it loses. */
  mate: number | null;
}

export interface SearchOptions {
  depth: number;
  lines?: number;
  /** Look only at these moves. */
  only?: string[];
  movetime?: number;
}

export interface Transport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
}

const MATE_CP = 100000;

/** Chance of winning from 0 to 100, using the curve Lichess publishes for its accuracy scores. */
export function winChance(line: Pick<Line, 'cp' | 'mate'>): number {
  if (line.mate !== null) return line.mate > 0 ? 100 : 0;
  return 100 / (1 + Math.exp(-0.00368208 * line.cp));
}

export function parseInfo(text: string): { index: number; line: Line } | null {
  if (!text.startsWith('info ') || / (lower|upper)bound /.test(text)) return null;
  const score = / score (cp|mate) (-?\d+)/.exec(text);
  const pv = / pv (.+)$/.exec(text);
  if (!score || !pv) return null;
  const value = Number(score[2]);
  const mate = score[1] === 'mate' ? value : null;
  const cp = mate === null ? value : mate > 0 ? MATE_CP - mate : -MATE_CP - mate;
  const index = Number(/ multipv (\d+)/.exec(text)?.[1] ?? 1);
  return { index, line: { pv: pv[1].trim().split(/\s+/), cp, mate } };
}

export class Engine {
  private transport: Transport;
  private listener: ((line: string) => void) | null = null;
  private queue: Promise<unknown>;

  constructor(transport: Transport) {
    this.transport = transport;
    transport.onLine(line => this.listener?.(line));
    this.queue = this.exchange(['uci'], line => line === 'uciok');
  }

  /** Finishes when Stockfish has loaded. */
  ready(): Promise<void> {
    return this.enqueue(() => this.exchange(['isready'], line => line === 'readyok'));
  }

  /** Best lines first. Empty only if the side to move has no legal moves. */
  search(fen: string, { depth, lines = 1, only, movetime }: SearchOptions): Promise<Line[]> {
    return this.enqueue(async () => {
      const found = new Map<number, Line>();
      const go = [`go depth ${depth}`];
      if (movetime) go.push(`movetime ${movetime}`);
      if (only) go.push(`searchmoves ${only.join(' ')}`); // must come last
      await this.exchange([`setoption name MultiPV value ${lines}`, `position fen ${fen}`, go.join(' ')], text => {
        const info = parseInfo(text);
        if (info) found.set(info.index, info.line);
        return text.startsWith('bestmove');
      });
      return [...found.values()].sort((a, b) => b.cp - a.cp);
    });
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const result = this.queue.then(job);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private exchange(commands: string[], isLast: (line: string) => boolean): Promise<void> {
    return new Promise(resolve => {
      this.listener = line => {
        if (!isLast(line)) return;
        this.listener = null;
        resolve();
      };
      for (const command of commands) this.transport.send(command);
    });
  }
}

export function browserEngine(onError: () => void): Engine {
  const worker = new Worker(new URL('engine/stockfish-19-lite-single.js', document.baseURI));
  worker.onerror = onError;
  return new Engine({
    send: command => worker.postMessage(command),
    onLine: listener => {
      worker.onmessage = event => String(event.data).split('\n').forEach(listener);
    }
  });
}
