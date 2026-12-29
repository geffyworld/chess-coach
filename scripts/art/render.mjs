/* Runs render.js in a browser and saves the pictures. See README.md. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const TYPE = { js: 'text/javascript', html: 'text/html' };
const server = createServer((request, response) => {
  try {
    const file = `.${decodeURIComponent(request.url.split('?')[0])}`;
    const data = readFileSync(file);
    response.setHeader('content-type', TYPE[file.split('.').at(-1)] ?? 'application/octet-stream');
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
}).listen(8123);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.goto('http://localhost:8123/page.html');
await page.waitForFunction('window.ready');
for (const set of await page.evaluate('sets')) {
  mkdirSync(`pieces/${set}`, { recursive: true });
  for (const side of 'wb')
    for (const type of 'KQRBNP') {
      const url = await page.evaluate(piece => draw(...piece), [set, side, type]);
      writeFileSync(`pieces/${set}/${side}${type.toLowerCase()}.webp`, Buffer.from(url.split(',')[1], 'base64'));
    }
}
await browser.close();
server.close();
