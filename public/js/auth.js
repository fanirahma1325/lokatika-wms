// Lokatika — akun & sesi login (admin dan petugas).
// Peran:  admin   → backoffice (denah, slotting, master SKU, label, akun) + aplikasi iPad/HP
//         petugas → aplikasi iPad/HP: mencatat ambil, simpan, hitung, pindah box. Cari lokasi tidak perlu login.
// Mode server (npm run dev): password diperiksa server (hash scrypt di data/admin.json), sesi berupa cookie HttpOnly.
//   Halaman admin tidak dikirim tanpa sesi admin, dan perubahan data ditolak server tanpa sesi.
// Mode hosting statis (Netlify Drop, GitHub Pages): tidak ada server, jadi password dicocokkan di browser terhadap
//   hash PBKDF2 di admin-auth.json. Ini penghalang akses biasa, BUKAN pengaman sungguhan: file statis tetap dapat
//   diunduh langsung. Karena itu versi publik hanya memakai data anonim.

const KEY = 'lokatika-sesi';
const ADMIN_HOURS = 8, PETUGAS_HOURS = 12;
const MAX_TRY = 5, LOCK_MS = 60_000, TRY_KEY = 'lokatika-login-try';
export const ROLES = { admin: 'Admin gudang', petugas: 'Petugas gudang' };
export const MIN_PASS = { admin: 8, petugas: 6 };
export const validUser = u => /^[a-z0-9._-]{3,32}$/.test(u);

async function api(path, opt = {}) {
  try {
    const r = await fetch(new URL('api/' + path, document.baseURI.replace(/[^/]*$/, '')), {
      credentials: 'same-origin', cache: 'no-store', ...opt,
      headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) },
    });
    const isJson = (r.headers.get('content-type') || '').includes('application/json');
    if (!isJson) return { server: false };
    return { server: true, status: r.status, body: await r.json() };
  } catch { return { server: false }; }
}

// Sesi statis: petugas di iPad memakai localStorage (bertahan saat aplikasi ditutup), admin memakai sessionStorage.
const stores = () => [sessionStorage, localStorage];
function readLocal() {
  for (const st of stores()) { try { const v = JSON.parse(st.getItem(KEY) || 'null'); if (v) return v; } catch {} }
  return null;
}
function writeLocal(v, remember) {
  for (const st of stores()) { try { st.removeItem(KEY); } catch {} }
  if (!v) return;
  try { (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(v)); } catch {}
}

/** Sesi aktif: {mode, user, nama, role, exp} atau null. */
export async function currentSession() {
  const r = await api('session');
  if (r.server) return r.status === 200 ? { mode: 'server', role: 'admin', ...r.body } : null;
  const s = readLocal();
  if (s && s.exp > Date.now()) return { mode: 'static', user: s.user, nama: s.nama || s.user, role: s.role || 'admin', exp: s.exp };
  writeLocal(null);
  return null;
}
export const isServer = async () => (await api('session')).server;

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
async function pbkdf2(pass, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: iter }, key, 256));
}
function same(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function lockState() { try { return JSON.parse(localStorage.getItem(TRY_KEY) || '{"n":0,"until":0}'); } catch { return { n: 0, until: 0 }; } }
function saveLock(v) { try { localStorage.setItem(TRY_KEY, JSON.stringify(v)); } catch {} }

/** Daftar akun hosting statis (tanpa hash) — untuk halaman Pengaturan. */
export async function staticAccounts() {
  try {
    const cfg = await (await fetch('admin-auth.json', { cache: 'no-store' })).json();
    return (cfg.users || []).map(u => ({ ...u, role: u.role || 'admin', nama: u.nama || u.user, aktif: u.aktif !== false }));
  } catch { return []; }
}

/** Masuk. opts.remember: simpan sesi di perangkat (iPad petugas). Mengembalikan {ok, session} atau {ok:false, error}. */
export async function login(user, pass, opts = {}) {
  user = String(user || '').trim().toLowerCase();
  const r = await api('login', { method: 'POST', body: JSON.stringify({ user, pass }) });
  if (r.server) return r.status === 200 ? { ok: true, session: { mode: 'server', ...r.body } } : { ok: false, error: r.body?.error || 'Login gagal' };
  // hosting statis
  const lk = lockState();
  if (lk.until > Date.now()) return { ok: false, error: `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((lk.until - Date.now()) / 1000)} detik.` };
  const users = await staticAccounts();
  if (!users.length) return { ok: false, error: 'Server Lokatika belum aktif. Deploy situs lewat GitHub atau Netlify CLI (bukan seret folder) agar login dan sinkron berjalan.' };
  if (!crypto?.subtle) return { ok: false, error: 'Browser ini tidak mendukung login aman (butuh https).' };
  const u = users.find(x => x.user === user);
  const h = await pbkdf2(String(pass || ''), u ? u.salt : users[0].salt, u ? u.iter : users[0].iter);
  if (u && same(h, u.hash) && u.aktif) {
    saveLock({ n: 0, until: 0 });
    const s = { user, nama: u.nama, role: u.role, exp: Date.now() + (u.role === 'admin' ? ADMIN_HOURS : PETUGAS_HOURS) * 3600e3 };
    writeLocal(s, !!opts.remember);
    return { ok: true, session: { mode: 'static', ...s } };
  }
  const n = lk.n + 1;
  saveLock(n >= MAX_TRY ? { n: 0, until: Date.now() + LOCK_MS } : { n, until: 0 });
  return { ok: false, error: u && !u.aktif && same(h, u.hash) ? 'Akun ini dinonaktifkan admin.' : 'Nama pengguna atau password salah.' };
}

export async function logout() {
  const r = await api('logout', { method: 'POST', body: '{}' });
  writeLocal(null);
  return r;
}

/** Ganti password sendiri (mode server). */
export async function changePassword(oldPass, newPass) {
  const r = await api('password', { method: 'POST', body: JSON.stringify({ old: oldPass, new: newPass }) });
  if (!r.server) return { ok: false, error: 'Ganti password dari halaman ini hanya tersedia di mode server (npm run dev).' };
  return r.status === 200 ? { ok: true } : { ok: false, error: r.body?.error || 'Gagal mengganti password' };
}

// ---------- kelola akun (admin, mode server) ----------
export async function listUsers() {
  const r = await api('users');
  if (!r.server) return { ok: false, error: 'Mode statis' };
  return r.status === 200 ? { ok: true, users: r.body.users } : { ok: false, error: r.body?.error || 'Gagal memuat akun' };
}
export async function saveUser(u) {
  const r = await api('users', { method: 'POST', body: JSON.stringify(u) });
  return r.server && r.status === 200 ? { ok: true } : { ok: false, error: r.body?.error || 'Gagal menyimpan akun' };
}
export async function removeUser(user) {
  const r = await api('users/remove', { method: 'POST', body: JSON.stringify({ user }) });
  return r.server && r.status === 200 ? { ok: true } : { ok: false, error: r.body?.error || 'Gagal menghapus akun' };
}

// ---------- kelola akun (admin, hosting statis): hasilnya diunduh sebagai admin-auth.json lalu diunggah ulang ----------
export async function staticEntry(user, pass, role, nama, aktif = true) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16))), iter = 210000;
  return { user, nama, role, aktif, salt, iter, hash: await pbkdf2(String(pass), salt, iter) };
}
export function staticFile(users) {
  return JSON.stringify({ note: 'Hash PBKDF2-SHA256 untuk login Lokatika di hosting statis (admin & petugas). Ini penghalang akses biasa, bukan pengaman server.', users }, null, 1);
}

/** Penjaga aplikasi petugas (iPad & HP): wajib masuk dengan akun petugas atau admin. */
export async function guardApp() {
  const s = await currentSession();
  if (!s) {
    const next = (location.pathname.replace(/^.*\//, '') || './') + location.search + location.hash;
    location.replace(`masuk.html?next=${encodeURIComponent(next)}`);
    return null;
  }
  document.documentElement.classList.remove('auth-wait');
  return s;
}

/** Penjaga halaman admin: lanjut bila ada sesi admin, selain itu arahkan ke login. */
export async function guard() {
  const s = await currentSession();
  if (!s || s.role !== 'admin') {
    const next = location.pathname.replace(/^.*\//, '') + location.hash;
    location.replace(`login.html?next=${encodeURIComponent(next || 'admin.html')}${s ? '&peran=petugas' : ''}`);
    return null;
  }
  document.documentElement.classList.remove('auth-wait');
  return s;
}
