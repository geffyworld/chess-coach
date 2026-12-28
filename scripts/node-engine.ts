import { createRequire } from 'node:module';
import { Engine } from '../src/engine.ts';

/** The same Stockfish build that the site uses, running in Node. */
export function nodeEngine(): Engine {
  let listener: (line: string) => void = () => undefined;
  const load = createRequire(import.meta.url)('stockfish');
  const engine = load('lite-single', (line: string) => listener(line));
  return new Engine({ send: c => engine.processCommand(c), onLine: l => (listener = l) });
}
