// Server lokal Lokatika: menjalankan fungsi Netlify yang sama (netlify/functions/api.mjs) dengan penyimpanan file
// di folder .data/. Pakai untuk mencoba di laptop:  node dev-server.mjs   lalu buka http://localhost:8888
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(BASE, 'public');
const DATA = path.join(BASE, '.data');
fs.mkdirSync(DATA, { recursive: true });
const file = k => path.join(DATA, encodeURIComponent(k) + '.json');
globalThis.__LOKATIKA_STORE__ = {
  async get(k) { try { return JSON.parse(fs.readFileSync(file(k), 'utf8')); } catch { return null; } },
  async setJSON(k, v) { fs.writeFileSync(file(k), JSON.stringify(v)); },
  async delete(k) { try { fs.unlinkSync(file(k)); } catch {} },
};
const { default: api } = await import('./netlify/functions/api.mjs');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const PORT = Number(process.env.PORT || 8888);

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith('/api/')) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await api(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
    const h = {}; r.headers.forEach((v, k) => { h[k] = v; });
    res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let p = decodeURIComponent(url.pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404, { 'content-type': 'text/html' }); res.end('<h1>404</h1>'); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log(`Lokatika lokal: http://localhost:${PORT}  (Backoffice: /admin.html · iPad: / · HP: /hp.html)`));
