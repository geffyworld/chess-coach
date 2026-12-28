import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Fills in the list of files that src/sw.js keeps for offline use. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter(f => f !== 'index.html');
      const pieces = readdirSync('public/pieces').map(f => `pieces/${f}`);
      const files = ['./', ...built, ...pieces, 'manifest.webmanifest', 'knight.svg', 'knight-32.png', 'knight-180.png', 'knight-192.png', 'knight-512.png'];
      const version = createHash('sha256');
      for (const file of Object.values(bundle)) version.update(file.type === 'chunk' ? file.code : file.source);
      for (const file of files.slice(1 + built.length)) version.update(readFileSync(`public/${file}`));
      const source = readFileSync('src/sw.js', 'utf8')
        .replace("'VERSION'", JSON.stringify(version.digest('hex').slice(0, 12)))
        .replace("['FILES']", JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    }
  };
}

// Relative paths let the site work from any GitHub Pages address.
export default defineConfig({ base: './', plugins: [offline()] });
