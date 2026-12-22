// Lokatika — server sinkron untuk Netlify (Functions + Blobs).
// Satu fungsi melayani semua /api/*: sesi login (cookie HttpOnly bertanda tangan), akun admin/petugas,
// dan "state" bersama (denah, penempatan, transaksi) dengan nomor revisi agar Backoffice, iPad, dan HP sinkron.
import crypto from 'node:crypto';

export const config = { path: '/api/*' };

const VERSION = '5.0';
const COOKIE = 'lok_sess';
const HOURS = { admin: 8, petugas: 12 };
const MIN_PASS = { admin: 8, petugas: 6 };
const PRESENCE_WINDOW = 120e3, PRESENCE_WRITE = 30e3;
// Akun awal (hash PBKDF2-SHA256). Password awal: admin/AdminLokatika26, petugas1/gudang123, petugas2/gudang456.
// Segera ganti dari Backoffice → Pengaturan & data setelah deploy.
const SEED = [
 {
  "user": "admin",
  "nama": "Admin Gudang",
  "role": "admin",
  "aktif": true,
  "salt": "7d139109e7c0a9ed41bc1fc9b1ec596e",
  "iter": 210000,
  "hash": "e7fa4177f461b2d0f35a6473cfab64a2d75a7603b8b80742b96d659561c4f406"
 },
 {
  "user": "petugas1",
  "nama": "Petugas Gudang 1",
  "role": "petugas",
  "aktif": true,
  "salt": "51cee2741a41138cf101686939427b14",
  "iter": 210000,
  "hash": "37b74f7596b0111a9a56c03bb0d3dd1ddb4e6dea3fbe21c8046a23ad4511a95b"
 },
 {
  "user": "petugas2",
  "nama": "Petugas Gudang 2",
  "role": "petugas",
  "aktif": true,
  "salt": "fc6a13775aefeae3b1db1916a27f4d02",
  "iter": 210000,
  "hash": "4aecd3e381e4d51c317342a515da6ba4eabef805df0a499236b008ac84a6aac8"
 }
];

// ---------- penyimpanan ----------
// Store dibuat ulang di setiap permintaan. Token akses Netlify Blobs berlaku per permintaan dan kedaluwarsa,
// jadi store yang disimpan dari permintaan sebelumnya memicu "Failed to decode token: Token expired".
let _getStore = null;
async function store() {
  if (globalThis.__LOKATIKA_STORE__) return globalThis.__LOKATIKA_STORE__;   // uji lokal
  if (!_getStore) ({ getStore: _getStore } = await import('@netlify/blobs'));
  return _getStore({ name: 'lokatika', consistency: 'strong' });
}
const getJSON = async k => (await store()).get(k, { type: 'json' });
const setJSON = async (k, v) => (await store()).setJSON(k, v);

async function users() {
  let u = await getJSON('users');
  if (!Array.isArray(u) || !u.length) { u = SEED.map(x => ({ ...x })); await setJSON('users', u); }
  return u;
}
async function secret() {
  if (process.env.LOKATIKA_SECRET) return process.env.LOKATIKA_SECRET;
  let s = await getJSON('secret');
  if (!s?.key) { s = { key: crypto.randomBytes(32).toString('hex') }; await setJSON('secret', s); }
  return s.key;
}

// ---------- utilitas ----------
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...headers },
});
const b64u = b => Buffer.from(b).toString('base64url');
const pbkdf2 = (pass, salt, iter) => crypto.pbkdf2Sync(String(pass), Buffer.from(salt, 'hex'), iter, 32, 'sha256').toString('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const validUser = u => /^[a-z0-9._-]{3,32}$/.test(u);
const pub = u => ({ user: u.user, nama: u.nama || u.user, role: u.role, aktif: u.aktif !== false });
function hashEntry(pass) { const salt = crypto.randomBytes(16).toString('hex'), iter = 210000; return { salt, iter, hash: pbkdf2(pass, salt, iter) }; }

async function sign(payload) {
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', await secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}
async function readSession(req) {
  const c = (req.headers.get('cookie') || '').split(/;\s*/).find(x => x.startsWith(COOKIE + '='));
  if (!c) return null;
  const [body, sig] = c.slice(COOKIE.length + 1).split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', await secret()).update(body).digest('base64url');
  if (!same(sig, good)) return null;
  let p; try { p = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
  if (!p || p.exp < Date.now()) return null;
  const u = (await users()).find(x => x.user === p.user);
  if (!u || u.aktif === false || (u.pv || 0) !== (p.pv || 0)) return null;   // nonaktif / password diganti → sesi lama gugur
  return { user: u.user, nama: u.nama || u.user, role: u.role, exp: p.exp };
}
function cookie(token, maxAgeSec, req) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}
async function body(req) { try { return await req.json(); } catch { return {}; } }

// ---------- Tika (AI opsional) ----------
// Aktif bila environment variable ANTHROPIC_API_KEY diisi di Netlify. Tanpa itu, Tika menjawab dari data lokal di browser.
async function askAI(req) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json(503, { error: 'AI belum diaktifkan di server.' });
  if (!(await readSession(req))) return json(401, { error: 'Sesi berakhir. Masuk lagi.' });
  const { question = '', context = '', history = [] } = await body(req);
  const q = String(question).slice(0, 800).trim();
  if (!q) return json(400, { error: 'Pertanyaan kosong.' });
  const msgs = [];
  for (const h of (Array.isArray(history) ? history : []).slice(-6)) {
    const role = h.role === 'assistant' ? 'assistant' : 'user', content = String(h.content || '').slice(0, 1200).trim();
    if (!content) continue;
    if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + content; else msgs.push({ role, content });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (msgs.length && msgs[msgs.length - 1].role === 'user') msgs.pop();
  msgs.push({ role: 'user', content: `${String(context).slice(0, 6000)}\n\nPertanyaan petugas: ${q}` });
  const system = 'Kamu adalah Tika, asisten gudang aplikasi Lokatika (WMS Gudang Etiket). Jawab dalam bahasa Indonesia yang ramah, singkat (maks. 5 kalimat), dan praktis untuk petugas gudang. Gunakan HANYA data yang diberikan; jika data tidak ada, katakan tidak tahu dan sarankan cek di aplikasi. Jangan mengarang lokasi box atau angka stok. Kamu tidak bisa mengubah stok; semua pencatatan lewat tombol di aplikasi.';
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.LOKATIKA_AI_MODEL || 'claude-haiku-5-5', max_tokens: 500, system, messages: msgs }) });
    const j = await r.json();
    if (!r.ok) return json(502, { error: j?.error?.message || 'AI tidak menjawab.' });
    return json(200, { answer: (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim() });
  } catch (e) { return json(502, { error: 'AI tidak dapat dihubungi.' }); }
}

// ---------- handler ----------
export default async (req) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^.*?\/api\//, '').replace(/\/+$/, '');
  const m = req.method;
  try {
    if (route === 'info' && m === 'GET') return json(200, { app: 'Lokatika', version: VERSION, mode: 'netlify', sync: true });
    if (route === 'ai' && m === 'GET') return json(200, { enabled: !!process.env.ANTHROPIC_API_KEY, name: 'Tika' });
    if (route === 'ai' && m === 'POST') return askAI(req);

    if (route === 'login' && m === 'POST') {
      const { user: raw, pass } = await body(req);
      const user = String(raw || '').trim().toLowerCase();
      const lockKey = 'lock-' + b64u(user || '-');
      const lock = (await getJSON(lockKey)) || { n: 0, until: 0 };
      if (lock.until > Date.now()) return json(429, { error: `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((lock.until - Date.now()) / 1000)} detik.` });
      const list = await users(), u = list.find(x => x.user === user);
      const ok = u && same(pbkdf2(pass || '', u.salt, u.iter), u.hash);
      if (!ok) {
        const n = lock.n + 1; await setJSON(lockKey, n >= 5 ? { n: 0, until: Date.now() + 60e3 } : { n, until: 0 });
        return json(401, { error: 'Nama pengguna atau password salah.' });
      }
      if (u.aktif === false) return json(403, { error: 'Akun ini dinonaktifkan admin.' });
      if (lock.n) await setJSON(lockKey, { n: 0, until: 0 });
      const exp = Date.now() + (HOURS[u.role] || 8) * 3600e3;
      const token = await sign({ user: u.user, role: u.role, exp, pv: u.pv || 0 });
      return json(200, { user: u.user, nama: u.nama || u.user, role: u.role, exp }, { 'set-cookie': cookie(token, Math.round((exp - Date.now()) / 1000), req) });
    }
    if (route === 'logout') return json(200, { ok: true }, { 'set-cookie': cookie('', 0, req) });

    const s = await readSession(req);
    if (route === 'session') return s ? json(200, s) : json(401, { error: 'Belum masuk.' });
    if (!s) return json(401, { error: 'Sesi berakhir atau belum masuk.' });

    if (route === 'password' && m === 'POST') {
      const { old, new: nw } = await body(req);
      const list = await users(), u = list.find(x => x.user === s.user);
      if (!same(pbkdf2(old || '', u.salt, u.iter), u.hash)) return json(400, { error: 'Password lama salah.' });
      if (String(nw || '').length < MIN_PASS[u.role]) return json(400, { error: `Password minimal ${MIN_PASS[u.role]} karakter.` });
      Object.assign(u, hashEntry(nw), { pv: (u.pv || 0) + 1 }); await setJSON('users', list);
      const exp = Date.now() + (HOURS[u.role] || 8) * 3600e3;
      return json(200, { ok: true }, { 'set-cookie': cookie(await sign({ user: u.user, role: u.role, exp, pv: u.pv }), Math.round((exp - Date.now()) / 1000), req) });
    }

    // ---- data bersama ----
    if (route === 'rev' && m === 'GET') {
      const st = await getJSON('state');
      const dev = url.searchParams.get('dev'), cid = url.searchParams.get('cid');
      if (dev && cid && /^[\w-]{6,64}$/.test(cid)) {
        const pr = (await getJSON('presence')) || {}, now = Date.now(), cur = pr[cid];
        if (!cur || now - cur.at > PRESENCE_WRITE || cur.user !== s.user || cur.dev !== dev) {
          for (const k of Object.keys(pr)) if (now - pr[k].at > 24 * 3600e3) delete pr[k];
          pr[cid] = { dev: String(dev).slice(0, 16), user: s.user, nama: s.nama, role: s.role, at: now };
          await setJSON('presence', pr);
        }
      }
      return json(200, { rev: st?.rev ?? 0 });
    }
    if (route === 'state' && m === 'GET') return json(200, { state: await getJSON('state') });
    if (route === 'state' && m === 'PUT') {
      const { baseRev, state } = await body(req);
      if (!state || state.v !== 2 || !state.layout || !Array.isArray(state.tx)) return json(400, { error: 'Format data tidak dikenal.' });
      const cur = await getJSON('state'), curRev = cur?.rev ?? 0;
      if (cur && Number(baseRev) !== curRev) return json(409, { rev: curRev, error: 'Data sudah diubah perangkat lain.' });
      if (s.role !== 'admin' && cur) {   // petugas hanya boleh menambah transaksi & penempatan hasil pindah box
        const keep = ['layout', 'extra', 'overrides', 'settings'];
        for (const k of keep) if (JSON.stringify(cur[k]) !== JSON.stringify(state[k])) return json(403, { error: 'Perubahan ini khusus admin.' });
        if (state.tx.length < cur.tx.length || (cur.tx[0] && !state.tx.some(t => t.id === cur.tx[0].id))) return json(403, { error: 'Riwayat transaksi tidak boleh dihapus.' });
      }
      state.rev = curRev + 1; state.savedAt = new Date().toISOString(); state.savedBy = s.user;
      await setJSON('state', state);
      return json(200, { rev: state.rev });
    }
    if (route === 'presence' && m === 'GET') {
      const pr = (await getJSON('presence')) || {}, now = Date.now();
      const list = Object.entries(pr).filter(([, v]) => now - v.at < PRESENCE_WINDOW).map(([cid, v]) => ({ cid, ...v, ago: Math.round((now - v.at) / 1000) }));
      return json(200, { devices: list.sort((a, b) => a.ago - b.ago) });
    }

    // ---- akun (admin) ----
    if (route.startsWith('users')) {
      if (s.role !== 'admin') return json(403, { error: 'Khusus admin.' });
      const list = await users();
      if (route === 'users' && m === 'GET') return json(200, { users: list.map(pub) });
      if (route === 'users' && m === 'POST') {
        const b = await body(req), user = String(b.user || '').trim().toLowerCase(), role = b.role === 'admin' ? 'admin' : 'petugas';
        if (!validUser(user)) return json(400, { error: 'Nama pengguna 3–32 karakter: huruf kecil, angka, titik, minus, garis bawah.' });
        let u = list.find(x => x.user === user);
        if (!u && !b.pass) return json(400, { error: 'Password wajib untuk akun baru.' });
        if (b.pass && String(b.pass).length < MIN_PASS[role]) return json(400, { error: `Password ${role} minimal ${MIN_PASS[role]} karakter.` });
        const aktif = b.aktif !== false;
        const others = list.filter(x => x.user !== user && x.role === 'admin' && x.aktif !== false);
        if (u?.role === 'admin' && (role !== 'admin' || !aktif) && !others.length) return json(400, { error: 'Harus ada minimal satu admin aktif.' });
        if (!u) { u = { user }; list.push(u); }
        Object.assign(u, { nama: String(b.nama || u.nama || user).trim().slice(0, 40), role, aktif });
        if (b.pass) Object.assign(u, hashEntry(b.pass), { pv: (u.pv || 0) + 1 });
        await setJSON('users', list);
        return json(200, { ok: true, user: pub(u) });
      }
      if (route === 'users/remove' && m === 'POST') {
        const { user } = await body(req);
        const u = list.find(x => x.user === user);
        if (!u) return json(404, { error: 'Akun tidak ditemukan.' });
        if (u.user === s.user) return json(400, { error: 'Tidak bisa menghapus akun sendiri.' });
        if (u.role === 'admin' && !list.some(x => x.user !== user && x.role === 'admin' && x.aktif !== false)) return json(400, { error: 'Harus ada minimal satu admin aktif.' });
        await setJSON('users', list.filter(x => x.user !== user));
        return json(200, { ok: true });
      }
    }
    return json(404, { error: 'Endpoint tidak dikenal.' });
  } catch (err) {
    console.error(err);
    return json(500, { error: 'Server Lokatika bermasalah: ' + (err?.message || err) });
  }
};
