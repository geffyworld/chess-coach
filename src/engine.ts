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
  close?(): void;
}

const MATE_CP = 100000;
/** Seconds without an answer. No search is allowed more than two. */
const QUIET_LIMIT = 8;
const LOAD_LIMIT = 45;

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
  private transport!: Transport;
  private open: () => Transport;
  private listener: ((line: string) => void) | null = null;
  private queue: Promise<unknown>;
  /** Goes up when you leave a screen. */
  private era = 0;
  private searching = false;

  constructor(open: Transport | (() => Transport)) {
    this.open = typeof open === 'function' ? open : () => open;
    this.queue = this.start();
    this.queue.catch(() => undefined);
  }

  private start(): Promise<void> {
    this.transport?.close?.();
    this.transport = this.open();
    this.transport.onLine(line => this.listener?.(line));
    return this.exchange(['uci'], line => line === 'uciok', LOAD_LIMIT);
  }

  /** Finishes when Stockfish has loaded. */
  ready(): Promise<void> {
    return this.enqueue(() => this.exchange(['isready'], line => line === 'readyok'));
  }

  /** Best lines first. Empty only if the side to move has no legal moves. */
  search(fen: string, { depth, lines = 1, only, movetime }: SearchOptions): Promise<Line[]> {
    const { era } = this;
    return this.wanted(era, async () => {
      let found = new Map<number, Line>();
      const go = [`go depth ${depth}`];
      if (movetime) go.push(`movetime ${movetime}`);
      if (only) go.push(`searchmoves ${only.join(' ')}`); // must come last
      const run = () =>
        this.exchange([`setoption name MultiPV value ${lines}`, `position fen ${fen}`, go.join(' ')], text => {
          const info = parseInfo(text);
          if (info) found.set(info.index, info.line);
          return text.startsWith('bestmove');
        });
      this.searching = true;
      try {
        await run();
      } catch (error) {
        if (era !== this.era) throw error;
        // Stockfish went quiet, for example because iPadOS stopped it. Start a new one and ask again.
        await this.start();
        found = new Map();
        await run();
      } finally {
        this.searching = false;
      }
      return [...found.values()].sort((a, b) => b.cp - a.cp);
    });
  }

  /** Drops every search asked for so far. Their promises never settle, so nothing late reaches a screen that is gone. */
  leave(): void {
    this.era++;
    if (this.searching) this.transport.send('stop');
  }

  private wanted<T>(era: number, job: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.enqueue(async () => {
        if (era !== this.era) return;
        try {
          const result = await job();
          if (era === this.era) resolve(result);
        } catch (error) {
          if (era === this.era) reject(error);
        }
      }).catch(() => undefined);
    });
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const result = this.queue.then(job);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private exchange(commands: string[], isLast: (line: string) => boolean, limit = QUIET_LIMIT): Promise<void> {
    return new Promise((resolve, reject) => {
      // Counts seconds that really ran, so time spent in the background doesn't add up.
      let quiet = 0;
      const clock = setInterval(() => {
        if (++quiet < limit) return;
        clearInterval(clock);
        this.listener = null;
        reject(new Error('Stockfish does not answer'));
      }, 1000);
      this.listener = line => {
        if (!isLast(line)) return;
        clearInterval(clock);
        this.listener = null;
        resolve();
      };
      for (const command of commands) this.transport.send(command);
    });
  }
}

export function browserEngine(onError: () => void): Engine {
  return new Engine(() => {
    const worker = new Worker(new URL('engine/stockfish-19-lite-single.js', document.baseURI));
    worker.onerror = onError;
    return {
      send: command => worker.postMessage(command),
      onLine: listener => {
        worker.onmessage = event => String(event.data).split('\n').forEach(listener);
      },
      close: () => worker.terminate()
    };
  });
}
