import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';

const PUBLIC = new URL('./public/', import.meta.url);
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};
const DEFAULT_DATA = fileURLToPath(new URL('./data/', import.meta.url));

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

export function createServer({ store = createStore({ dir: DEFAULT_DATA }) } = {}) {
  async function health(res) {
    const data = await store.load();
    const counts = Object.fromEntries(
      ['contacts', 'angles', 'pitches', 'coverage'].map((k) => [k, data[k].length]),
    );
    send(res, 200, { ok: true, counts });
  }

  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && pathname === '/health') return await health(res);
      if (pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
      const file = req.method === 'GET' && STATIC[pathname];
      if (file) {
        res.writeHead(200, { 'content-type': file[1] });
        return res.end(await readFile(new URL(file[0], PUBLIC)));
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      console.error(err);
      send(res, 500, { error: 'Something went wrong on the server' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 5195;
  const host = process.env.HOST || '127.0.0.1';
  createServer().listen(port, host, () => {
    console.log(`PR Desk on http://${host}:${port}/`);
  });
}
