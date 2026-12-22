// Penyimpanan bersama. Mode server: data/state.json via API (iPad & PC berbagi). Mode lokal: localStorage.
import { defaultLayout, slotsOf, parseSlot, validateLayout } from './layout.js';
import { autoSlot, skuIndex } from './slotting.js';

const LS = 'lokatika-state-v2';
export const TX = {
  in: 'Barang masuk', out: 'Ambil / keluar', adjust: 'Koreksi stok', count: 'Hitung fisik', relocate: 'Pindah box',
};

let data = null, state = null, mode = 'local', listeners = [], derived = null, polling = null;
// Status sinkron untuk ditampilkan di header semua tampilan (Backoffice, iPad, HP).
const status = { mode: 'local', online: false, lastSync: 0, reason: '' };
const statusListeners = [];
let client = { dev: 'web', cid: '' };
export const getStatus = () => ({ ...status, rev: state?.rev ?? 0 });
export function onStatus(fn) { statusListeners.push(fn); fn(getStatus()); }
const emitStatus = () => statusListeners.forEach(f => f(getStatus()));
/** Nama perangkat untuk daftar "Perangkat tersambung" di Backoffice: 'backoffice' | 'ipad' | 'hp'. */
export function setClient(dev) {
  let cid = ''; try { cid = localStorage.getItem('lokatika-cid') || ''; if (!cid) { cid = (crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^\w-]/g, '').slice(0, 32); localStorage.setItem('lokatika-cid', cid); } } catch {}
  client = { dev, cid };
}
const revUrl = () => `api/rev?dev=${encodeURIComponent(client.dev)}&cid=${encodeURIComponent(client.cid)}`;
const POLL_MS = 8000;

export const getData = () => data;
export const getState = () => state;
export const getMode = () => mode;
export function onChange(fn) { listeners.push(fn); }
const emit = () => { derived = null; listeners.forEach(f => f(state)); };

export function freshState(items) {
  const layout = defaultLayout();
  return {
    v: 2, rev: 0, createdAt: new Date().toISOString(), dataHash: data?.meta?.sourceHash || '', layout, assign: autoSlot(items, layout).assign,
    tx: [], log: [{ at: new Date().toISOString(), by: 'Sistem', what: 'Layout usulan dibuat: class-based ABC-FSN data Sep 2025 – Sep 2026' }],
    extra: [], overrides: {}, settings: { operators: ['Operator gudang'], baseUrl: '', tolerance: 0, reorderDays: 30, overDays: 180 },
  };
}

function check(s) {
  if (!s || s.v !== 2 || !s.layout || !s.assign || !Array.isArray(s.tx)) throw Error('Format data Lokatika tidak dikenal.');
  validateLayout(s.layout);
  s.extra ||= []; s.overrides ||= {}; s.log ||= []; s.settings ||= {}; s.settings.operators ||= ['Operator gudang'];
  return s;
}

async function fetchJson(url, opt) {
  const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...opt });
  if (r.status === 401) { const e = Error('Sesi berakhir atau belum masuk. Masuk dengan akun petugas untuk mencatat.'); e.auth = true; throw e; }
  if (!r.ok && r.status !== 409) throw Error(`Server menjawab ${r.status}`);
  return { status: r.status, body: await r.json() };
}

export async function boot() {
  const r = await fetch('data.json', { cache: 'no-store' });
  if (!r.ok) throw Error('data.json tidak dapat dimuat. Jalankan lewat "npm run dev", bukan membuka file langsung.');
  data = await r.json();
  try { await fetchJson(revUrl()); mode = 'server'; }
  catch (e) { if (e.auth) throw e; mode = 'local'; status.reason = 'Server sinkron tidak aktif — data hanya tersimpan di perangkat ini.'; }
  status.mode = mode; status.online = mode === 'server'; status.lastSync = Date.now();
  if (mode === 'server') {
    const { body } = await fetchJson('api/state');
    if (body.state) state = check(body.state);
    else { state = freshState(data.items); await push(state, 0); }
    // Data analisis baru: simpan ke server bila perangkat ini sudah masuk; bila belum, dipakai lokal dulu
    // dan tersimpan saat admin/petugas berikutnya mencatat.
    if (await migrateData()) await mutate(() => {}).catch(() => {});
    startPolling();
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopPolling(); else { poll(); startPolling(); } });
    window.addEventListener('focus', () => poll());
    window.addEventListener('online', () => poll());
  } else {
    try { const raw = localStorage.getItem(LS); state = raw ? check(JSON.parse(raw)) : freshState(data.items); }
    catch { state = freshState(data.items); }
    migrateData();
    window.addEventListener('storage', e => { if (e.key === LS && e.newValue) { state = check(JSON.parse(e.newValue)); emit(); } });
  }
  emitStatus();
  return state;
}

// Data analisis berganti (mis. September → 13 bulan): transaksi & denah dipertahankan, slotting dibuat ulang dari ABC-FSN baru.
async function migrateData() {
  const h = data.meta.sourceHash;
  if (!h || state.dataHash === h) return false;
  const valid = new Set(data.items.map(i => i.c));
  state.assign = autoSlot(data.items, state.layout).assign;
  state.dataHash = h;
  state.log.unshift({ at: new Date().toISOString(), by: 'Sistem', what: `Data diperbarui ke ${data.meta.period} — layout usulan class-based diterapkan (${state.tx.filter(t => valid.has(t.sku)).length} transaksi lama dipertahankan)` });
  return true;
}

function startPolling() { stopPolling(); if (!document.hidden) polling = setInterval(poll, POLL_MS); }
function stopPolling() { if (polling) clearInterval(polling); polling = null; }
let polling_busy = false;
export async function poll() {
  if (mode !== 'server' || polling_busy) return;
  polling_busy = true;
  try {
    const { body } = await fetchJson(revUrl());
    if (body.rev !== state.rev) { const s = await fetchJson('api/state'); if (s.body.state) { state = check(s.body.state); emit(); } }
    status.online = true; status.lastSync = Date.now(); status.reason = '';
  } catch (e) {
    status.online = false; status.reason = e.auth ? 'Sesi berakhir — masuk lagi.' : 'Tidak tersambung — mencoba lagi…';
    if (e.auth) { status.auth = true; }
  } finally { polling_busy = false; emitStatus(); }
}

async function push(next, baseRev) {
  const { status, body } = await fetchJson('api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev, state: next }) });
  if (status === 409) return false;
  next.rev = body.rev; return true;
}

// Ubah data secara aman: fungsi dijalankan ulang di atas data terbaru bila ada perangkat lain menyimpan duluan.
export async function mutate(fn) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const base = state, next = structuredClone(base);
    const result = fn(next);
    if (mode === 'server') {
      if (await push(next, base.rev)) { state = next; status.online = true; status.lastSync = Date.now(); emit(); emitStatus(); return result; }
      const s = await fetchJson('api/state'); state = check(s.body.state);
    } else {
      next.rev = base.rev + 1;
      localStorage.setItem(LS, JSON.stringify(next)); state = next; emit(); return result;
    }
  }
  throw Error('Data sedang diubah di perangkat lain. Coba simpan sekali lagi.');
}

export async function replaceState(next) { check(next); return mutate(s => { Object.keys(s).forEach(k => delete s[k]); Object.assign(s, structuredClone(next)); }); }

// ---------- turunan: master gabungan, stok, indeks box ----------
export function view() {
  if (derived) return derived;
  const items = [...data.items, ...state.extra].map(i => ({ ...i, ...(state.overrides[i.c] || {}) }));
  const byCode = new Map(items.map(i => [i.c, i]));
  const stock = Object.fromEntries(items.map(i => [i.c, i.k]));
  for (const t of [...state.tx].reverse()) if (t.d && stock[t.sku] !== undefined) stock[t.sku] = Math.max(0, stock[t.sku] + t.d);
  const slots = slotsOf(state.layout), slotMap = new Map(slots.map(s => [s.code, s]));
  const slotOf = skuIndex(state.assign);
  const barcodes = new Map(items.filter(i => i.bc).map(i => [i.bc.toUpperCase(), i.c]));
  derived = { items, byCode, stock, slots, slotMap, slotOf, barcodes };
  return derived;
}

export const itemOf = c => view().byCode.get(String(c));
export const contents = slot => (state.assign[slot] || []).map(itemOf).filter(Boolean);

// ---------- transaksi ----------
const uid = () => (crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2));
export function record(t) {
  const it = itemOf(t.sku);
  if (!it) throw Error('Kode barang tidak ditemukan.');
  if (!t.by?.trim()) throw Error('Masuk dengan akun petugas dahulu.');
  const q = Number(t.qty);
  if (t.type !== 'count' && t.type !== 'relocate' && !(q > 0)) throw Error('Jumlah harus lebih dari nol.');
  const stock = view().stock[it.c];
  let d = 0;
  if (t.type === 'in') d = q;
  if (t.type === 'out') { if (q > stock + 1e-9) throw Error(`Stok sistem hanya ${stock.toLocaleString('id-ID')} ${it.u}.`); d = -q; }
  if (t.type === 'adjust') { if (!t.note?.trim()) throw Error('Alasan koreksi wajib diisi.'); d = t.dir === 'minus' ? -Math.min(q, stock) : q; }
  if (t.type === 'count') { if (!(q >= 0)) throw Error('Isi hasil hitung (boleh 0).'); d = q - stock; }
  return mutate(s => {
    if (t.type === 'relocate') {
      const to = parseSlot(t.to)?.code;
      if (!to || !view().slotMap.has(to)) throw Error('Kode box tujuan tidak ada di denah.');
      if (to === view().slotOf[it.c]) throw Error(`Barang sudah berada di box ${to}. Pilih box lain.`);
      for (const k of Object.keys(s.assign)) s.assign[k] = s.assign[k].filter(c => c !== it.c);
      (s.assign[to] ||= []).push(it.c);
      for (const k of Object.keys(s.assign)) if (!s.assign[k].length) delete s.assign[k];
    }
    const row = { id: uid(), type: t.type, sku: it.c, qty: q, d, unit: it.u, by: t.by.trim(), at: new Date().toISOString(), slot: t.slot || view().slotOf[it.c] || '', to: t.to || '', note: t.note || '', ref: t.ref || '' };
    if (t.type === 'count') { row.sys = stock; row.counted = q; if (t.cond) row.cond = t.cond; }
    if (t.user) row.user = t.user;
    if (t.dur) row.dur = Math.round(t.dur);
    if (t.verified !== undefined) row.verified = !!t.verified;
    s.tx.unshift(row);
    if (s.tx.length > 20000) s.tx.length = 20000;
    return row;
  });
}

export function logEvent(s, by, what) { s.log.unshift({ at: new Date().toISOString(), by: by || 'Admin', what }); if (s.log.length > 2000) s.log.length = 2000; }

// ---------- pencarian & pemindaian ----------
export function search(q, limit = 60) {
  const v = view(), s = q.trim().toUpperCase();
  if (!s) return [];
  const words = s.split(/\s+/);
  const out = [];
  for (const it of v.items) {
    const hay = `${it.c} ${it.n} ${it.bc || ''} ${v.slotOf[it.c] || ''}`.toUpperCase();
    if (words.every(w => hay.includes(w))) out.push(it);
  }
  const rank = it => (it.c === s || v.slotOf[it.c] === s ? 0 : it.n.toUpperCase().startsWith(s) ? 1 : 2) * 10 + ({ Z1: 0, Z2: 1, Z3: 2, Z0: 3 }[it.z] ?? 4);
  return out.sort((a, b) => rank(a) - rank(b) || a.n.localeCompare(b.n)).slice(0, limit);
}

export function resolveCode(raw) {
  let code = String(raw || '').trim();
  if (!code) return { kind: 'invalid' };
  if (/^https?:\/\//i.test(code)) { try { const u = new URL(code); code = u.searchParams.get('loc') || u.searchParams.get('sku') || u.searchParams.get('rak') || ''; } catch { return { kind: 'invalid' }; } }
  const v = view(), up = code.toUpperCase();
  const slot = parseSlot(up); if (slot && v.slotMap.has(slot.code)) return { kind: 'slot', id: slot.code };
  if (/^RAK-?[A-Z]$/.test(up)) return { kind: 'rack', id: up.slice(-1) };
  if (v.byCode.has(code)) return { kind: 'item', id: code };
  if (v.byCode.has(up)) return { kind: 'item', id: up };
  if (v.barcodes.has(up)) return { kind: 'item', id: v.barcodes.get(up) };
  return { kind: 'unknown', code };
}
