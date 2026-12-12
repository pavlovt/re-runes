// A static server for dist/app/browser, with the fallback to index.html.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const root = new URL('./dist/app/browser/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon' };
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const file = join(root, path === '/' ? 'index.html' : path);
  const body = await readFile(file).catch(() => readFile(join(root, 'index.html')));
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'text/html' });
  res.end(body);
}).listen(Number(process.argv[2] ?? 4301));
