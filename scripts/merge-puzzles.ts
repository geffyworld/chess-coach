/* Joins the files from make-puzzles into src/puzzles.json, without near-copies.
   Usage: node --experimental-strip-types scripts/merge-puzzles.ts <file.json>... */
import { readFileSync, writeFileSync } from 'node:fs';

const MOST = 48;
const all: Record<string, string[][]> = {};
for (const path of process.argv.slice(2))
  for (const [kind, rows] of Object.entries(JSON.parse(readFileSync(path, 'utf8')) as Record<string, string[][]>)) (all[kind] ??= []).push(...rows);
const lines = Object.entries(all).map(([kind, rows]) => {
  const unique = [...new Map(rows.map(r => [r[0].split(' ')[0], r])).values()].slice(0, MOST);
  console.log(kind, unique.length);
  return `  "${kind}": [\n${unique.map(r => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`;
});
writeFileSync(new URL('../src/puzzles.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
