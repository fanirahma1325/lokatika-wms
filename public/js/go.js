// Lokatika — aplikasi operator iPad
import { boot, view, getState, getMode, getData, onChange, record, mutate, search, resolveCode, itemOf, contents, logEvent, TX, setClient } from './store.js';
import { mountSync, mountAccount } from './syncbar.js';
import { $, $$, esc, fmt, pct, when, tag, zoneChip, classChip, bayZones, floorSvg, elevation, openDialog, closeDialog, toast, openScanner } from './ui.js';
import { parseSlot, slotsOf } from './layout.js';
import { fillMissing, ZONES, slotZone } from './slotting.js';
import { onScan, lastScanned } from './hid.js';
import { CATS, thumb, tileBg, examples, catBySlug, catOf } from './etiket.js';
import { recommendSlots, CONDITIONS } from './advisor.js';
import { currentSession, login, logout, ROLES } from './auth.js';
import { mountTika } from './tika.js';
import { stockView, bindStock, newStockState, stockSummary, todaySummary, periodControls, bindPeriod, exportButtons, exportTx, inPeriod, periodLabel } from './insight.js';

const ICON = {
  home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  pick: '<path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="m12 11v5m-2.2-2.2L12 16l2.2-2.2"/>',
  put: '<path d="M3.5 8.5 12 4l8.5 4.5v9L12 22l-8.5-4.5z"/><path d="M3.5 8.5 12 13l8.5-4.5M12 13v9"/>',
  count: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  hist: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  spark: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.2l-1.8-5.6-5.7-1.8L10.2 9z"/><path d="M19 3v3M20.5 4.5h-3"/>',
  scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M7 12h10"/>',
  box: '<path d="M3.5 8.5 12 4l8.5 4.5v9L12 22l-8.5-4.5z"/><path d="M8 6.2 16.5 11"/>',
  more: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
  ask: '<path d="M12 3.5c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-.9 0-1.8-.1-2.6-.3L5 19.5l1.2-3.6c-1.7-1.3-2.7-3.1-2.7-5.2 0-4 3.8-7.2 8.5-7.2Z"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.9-3.6 3.9-5.6 7.5-5.6s6.6 2 7.5 5.6"/>',
  out: '<path d="M12 15V3m0 0-4 4m4-4 4 4"/><path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
// Navigasi utama: semua menu kerja tampil di depan.
const NAV = [['beranda', 'search', 'Cari'], ['ambil', 'pick', 'Ambil'], ['simpan', 'put', 'Simpan'], ['hitung', 'count', 'Hitung'], ['stok', 'box', 'Stok'], ['peta', 'map', 'Peta'], ['lainnya', 'more', 'Lainnya']];
const TITLES = { beranda: 'Cari', barang: 'Lokasi', box: 'Box', peta: 'Peta', lainnya: 'Lainnya', ambil: 'Ambil', simpan: 'Simpan', hitung: 'Hitung', riwayat: 'Riwayat', katalog: 'Contoh etiket', stok: 'Stok gudang', terambil: 'Stok gudang' };
const NAV_OF = { barang: 'beranda', box: 'beranda', cari: 'beranda', riwayat: 'lainnya', katalog: 'lainnya' };
let route = [], q = '', flow = null, tick = null, pickSt = newStockState(), histSt = { p: '7', from: '', to: '', type: '' }, tika = null;
let me = null;
const operator = () => (me && me.exp > Date.now() ? me.nama || me.user : '');
const who = () => ({ by: operator(), user: me?.user });
const go = h => { location.hash = h; };
const RECENT = 'lokatika-recent';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]'); } catch { return []; } };
const remember = c => { try { localStorage.setItem(RECENT, JSON.stringify([c, ...recent().filter(x => x !== c)].slice(0, 8))); } catch {} };
const forget = () => { try { localStorage.removeItem(RECENT); } catch {} };

function highlight(text, query) {
  let out = esc(text);
  for (const w of query.trim().split(/\s+/).filter(w => w.length > 1)) out = out.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<mark>$1</mark>');
  return out;
}

function chrome() {
  const r = route[0] || 'beranda', cur = NAV_OF[r] || r;
  $('#tabs').innerHTML = NAV.map(([h, ic, t]) => `<a href="#${h}" class="${cur === h ? 'on' : ''}" ${cur === h ? 'aria-current="page"' : ''}>${svg(ic)}<span>${t}</span></a>`).join('');
}

function needOperator(then) {
  if (operator()) return then();
  loginDialog(then);
}
function loginDialog(then) {
  const d = openDialog('Masuk petugas', `<p style="margin-top:0">Sesi berakhir. Masuk lagi dengan akun petugas untuk melanjutkan. Akun dibuat admin di backoffice.</p>
    <form id="lg" autocomplete="on"><label class="field">Nama pengguna<input name="user" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label class="field" style="margin-top:12px">Password<input name="pass" type="password" autocomplete="current-password" required></label>
    <label class="check-line" style="display:flex;gap:8px;align-items:center;margin-top:12px;font-size:15px"><input type="checkbox" name="remember" checked> Tetap masuk di perangkat ini (12 jam)</label>
    <p class="hint" id="lg-err" role="alert" style="color:var(--bad);min-height:20px"></p>
    <div class="form-foot"><button type="button" class="btn" data-close>Batal</button><button class="btn primary">Masuk</button></div></form>`);
  $$('[data-close]', d).forEach(b => b.onclick = closeDialog);
  setTimeout(() => $('[name=user]', d)?.focus(), 60);
  $('#lg', d).onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target), btn = $('#lg button.primary', d);
    btn.disabled = true; btn.textContent = 'Memeriksa…';
    const r = await login(f.get('user'), f.get('pass'), { remember: !!f.get('remember') });
    if (!r.ok) { $('#lg-err', d).textContent = r.error; btn.disabled = false; btn.textContent = 'Masuk'; $('[name=pass]', d).select(); return; }
    me = r.session; closeDialog(); toast(`Masuk sebagai ${me.nama || me.user}.`);
    if (then) then(); else render();
  };
}
function accountDialog() {
  if (!operator()) return loginDialog();
  const d = openDialog('Akun petugas', `<p style="margin-top:0">Masuk sebagai <b>${esc(me.nama || me.user)}</b> (${esc(me.user)} · ${esc(ROLES[me.role] || me.role)}).<br><span class="muted">Sesi berakhir ${new Date(me.exp).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}.</span></p>
    <div class="form-foot"><button class="btn" data-close>Tutup</button><button class="btn primary" id="lg-out">Keluar / ganti petugas</button></div>`);
  $$('[data-close]', d).forEach(b => b.onclick = closeDialog);
  $('#lg-out', d).onclick = async () => { await logout(); location.replace('masuk.html'); };
}
// Sesi habis di server saat mencatat: minta masuk lagi.
function authFail(err) {
  if (err?.auth) { me = null; toast(err.message, true); loginDialog(); return true; }
  return false;
}

// ---------------- beranda ----------------
const homeTerm = t => t.replace(/^(di ?mana|dimana|cari|carikan|lokasi|letak|ambil|simpan|stok)\s+/i, '').replace(/[?!]/g, '').trim();
function resultsHtml(list, quiet = false) {
  const v = view();
  if (!q.trim()) return '';
  if (!list.length && quiet) return '';
  if (!list.length) return `<div class="results"><div class="empty-state"><b>Tidak ditemukan</b>Coba kata lain, kode 7 digit, atau kode box seperti A03-2-04.</div></div>`;
  return `<div class="results">${list.map(it => `<a class="res" href="#barang/${it.c}"><div class="res-main">${thumb(catOf(it), 40)}<div><div class="nm">${highlight(it.n, q)}</div><div class="sub">${highlight(it.c, q)} · ${esc(it.cat)} · ${zoneChip(it.z)}</div></div></div><div class="stk">${fmt(v.stock[it.c])}<small>${esc(it.u)}</small></div>${tag(v.slotOf[it.c], 'sm')}</a>`).join('')}</div>`;
}

// ---------------- beranda sederhana: cari → lokasi ----------------
function locRow(it) {
  const v = view();
  return `<a class="find-row" href="#barang/${esc(it.c)}"><span class="find-txt"><b>${q ? highlight(it.n, homeTerm(q)) : esc(it.n)}</b><small>${q ? highlight(it.c, homeTerm(q)) : esc(it.c)}</small></span>${tag(v.slotOf[it.c])}<span class="find-go" aria-hidden="true">›</span></a>`;
}
function findResults() {
  const t = homeTerm(q);
  if (!t) return '';
  const r = resolveCode(t), list = search(t, 30);
  const box = r.kind === 'slot' ? `<a class="find-row box-row" href="#box/${r.id}"><span class="find-txt"><b>Buka box ${esc(r.id)}</b><small>${contents(r.id).length} barang di box ini</small></span>${tag(r.id)}<span class="find-go" aria-hidden="true">›</span></a>` : '';
  if (!list.length && !box) return `<div class="find-empty"><b>Tidak ditemukan</b><span>Coba kata lain, kode barang, atau kode box seperti A03-2-04.</span></div>`;
  return `<div class="find-list">${box}${list.map(locRow).join('')}</div>${list.length === 30 ? '<p class="hint">Menampilkan 30 teratas. Ketik lebih spesifik untuk mempersempit.</p>' : ''}`;
}
function home() {
  const items = recent().map(c => itemOf(c)).filter(Boolean), T = todaySummary();
  const tile = (href, ic, t, sub, cls = '') => `<a class="launch ${cls}" href="${href}"><span class="launch-ic">${svg(ic)}</span><b>${t}</b><small>${sub}</small></a>`;
  return `<section class="finder">
  <div class="finder-head"><div><h1>${(h => h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam')(new Date().getHours())}${operator() ? ', ' + esc(operator()) : ''}</h1><p class="finder-sub">${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · cari etiket atau pilih menu kerja.</p></div>
    <div class="today-mini"><span><b>${T.picks}</b> ambil</span><span><b>${T.puts}</b> masuk</span><span><b>${T.counts}</b> hitung</span><small>hari ini</small></div></div>
  <div class="finder-bar"><label class="searchbox">${svg('search', 'lens')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Nama, kode barang, atau kode box" value="${esc(q)}" aria-label="Cari etiket"></label>
    <button class="find-scan" data-act="scan">${svg('scan')}<span>Pindai</span></button></div>
  <div id="results">${findResults()}</div>
  <div id="home-rest" ${q.trim() ? 'hidden' : ''}>
    <div class="launch-grid">
      ${tile('#ambil', 'pick', 'Ambil', 'Keluarkan barang dari box', 'l-out')}
      ${tile('#simpan', 'put', 'Simpan', 'Barang masuk ke box', 'l-in')}
      ${tile('#hitung', 'count', 'Hitung', 'Cek fisik isi box', 'l-count')}
      ${(() => { const S = stockSummary(); return tile('#stok', 'box', 'Stok gudang', `${fmt(S.ada)} SKU ada stok · ${fmt(S.tipis)} menipis`, 'l-pick'); })()}
      ${tile('#peta', 'map', 'Peta gudang', 'Rak, bay, dan zona')}
      ${tile('#riwayat', 'hist', 'Riwayat', 'Semua catatan transaksi')}
    </div>
    ${items.length ? `<div class="find-head"><h2>Terakhir dicari</h2><button class="link-btn" data-act="clear-recent">Hapus</button></div><div class="find-list">${items.slice(0, 5).map(locRow).join('')}</div>` : ''}
  </div>
</section>`;
}

// ---------------- katalog contoh etiket ----------------
function katalogPage(slug) {
  const v = view(), c = slug && catBySlug(slug);
  if (!c) return `<a class="back" href="#beranda">‹ Menu</a><h1 class="flow-title">Contoh barang etiket</h1><p class="flow-sub">Jenis kemasan di Gudang Etiket beserta contoh barang dari data stock movement (kode &amp; nama dianonimkan). Gambar adalah ilustrasi jenis, bukan foto produk.</p>
  <div class="et-cards">${CATS.map(c => { const ex = examples(v.items, c), n = v.items.filter(i => i.cat === c.key).length; return `<a class="et-card" href="#katalog/${c.slug}"><div class="et-card-top" style="${tileBg(c)}">${thumb(c, 72)}<div><b>${esc(c.short)}</b><span>${fmt(n)} SKU</span></div></div><p>${esc(c.desc)}</p>
    <ul>${ex.map(it => `<li><span>${esc(it.n)}</span>${tag(v.slotOf[it.c], 'sm')}</li>`).join('')}</ul></a>`; }).join('')}</div>`;
  const list = v.items.filter(i => i.cat === c.key), rank = { Z1: 0, Z2: 1, Z3: 2, Z4: 3, Z0: 4 };
  list.sort((a, b) => rank[a.z] - rank[b.z] || (b.tor || 0) - (a.tor || 0) || a.n.localeCompare(b.n));
  const byZ = z => list.filter(i => i.z === z).length;
  return `<a class="back" href="#katalog">‹ Semua jenis</a>
  <div class="et-hero" style="${tileBg(c)}">${thumb(c, 96)}<div><h1>${esc(c.short)}</h1><p>${esc(c.desc)}</p><p class="et-z">${['Z1', 'Z2', 'Z3', 'Z4'].map(z => `${zoneChip(z)} ${fmt(byZ(z))}`).join(' · ')}</p></div></div>
  <div class="results">${list.slice(0, 60).map(it => `<a class="res" href="#barang/${it.c}"><div class="res-main">${thumb(c, 40)}<div><div class="nm">${esc(it.n)}</div><div class="sub">${esc(it.c)} · ${classChip(it.abc, it.fsn)} ${zoneChip(it.z)}</div></div></div><div class="stk">${fmt(v.stock[it.c])}<small>${esc(it.u)}</small></div>${tag(v.slotOf[it.c], 'sm')}</a>`).join('')}</div>
  ${list.length > 60 ? `<p class="hint">Menampilkan 60 dari ${fmt(list.length)} SKU (urut zona & perputaran). Cari nama di beranda untuk yang lain.</p>` : ''}`;
}

function aboutName(){openDialog('Mengapa Lokatika?',`<p><b>Lokatika</b> adalah nama yang dirancang dari <b>lokasi</b> dan <b>etiket</b>.</p><p>Nama ini mewakili tujuan aplikasi: membantu petugas menemukan lokasi etiket, mengenali barang melalui QR, serta mencatat penyimpanan dan pengambilan.</p><p class="hint">Ini konsep penamaan proyek PASTI, bukan nama produk resmi perusahaan.</p>`);}

// ---------------- barang ----------------
function placeFor(it) {
  const v = view(), cur = v.slotOf[it.c];
  if (cur) return cur;
  const s = getState(), trial = fillMissing([{ ...it, z: it.z === 'Z0' ? 'Z2' : it.z }], s.layout, s.assign);
  return Object.entries(trial.assign).find(([, l]) => l.includes(it.c))?.[0] || '';
}

function mapCard(slot, title = 'Rute dari pintu receiving') {
  const s = getState(), v = view(), p = parseSlot(slot);
  const seg = p && s.layout.segments.find(g => g.rack === p.rack && p.bay >= g.from && p.bay <= g.to);
  return `<div class="mapcard"><h3>${title}</h3>
    ${floorSvg({ layout: s.layout, zones: bayZones(s.assign, v.byCode), target: slot, focus: true })}
    <div style="margin-top:12px">${seg ? elevation(seg, { assign: s.assign, byCode: v.byCode, stock: v.stock, target: slot, bays: [p.bay] }) : '<div class="empty-state">Belum ada box.</div>'}
    <div class="legend" style="margin-top:12px"><span><i style="background:var(--tag)"></i>Box tujuan</span><span><i style="background:var(--z1)"></i>Z1</span><span><i style="background:var(--z2)"></i>Z2</span><span><i style="background:var(--z3)"></i>Z3</span><span><i style="background:var(--z4)"></i>Z4</span>${seg ? `<a class="btn small quiet" href="#peta/${seg.id}/${slot}">Peta penuh</a>` : ''}</div></div></div>`;
}

function sayWhere(slot) {
  const p = parseSlot(slot);
  return p ? `Rak <b>${p.rack}</b>, bay <b>${p.bay}</b>, tingkat <b>${p.level}</b>, box ke-<b>${p.box}</b>` : 'Barang ini belum punya box.';
}

function itemPage(code) {
  const v = view(), it = itemOf(code);
  if (!it) return `<a class="back" href="#beranda">‹ Cari lagi</a><div class="empty-state"><b>Barang tidak ditemukan</b>${esc(code)}</div>`;
  remember(it.c);
  const slot = v.slotOf[it.c], mates = slot ? contents(slot).filter(x => x.c !== it.c) : [];
  return `<a class="back" href="#beranda">‹ Cari lagi</a>
  <div class="loc-grid"><div class="loc-main">
    <h1 class="loc-name">${esc(it.n)}</h1>
    <p class="loc-meta"><span class="num">${esc(it.c)}</span> · ${esc(it.cat)}</p>
    <div class="loc-card">
      <span class="lbl">Lokasi box</span>
      ${tag(slot, 'xl')}
      <span class="say">${sayWhere(slot)}</span>
      ${mates.length ? `<span class="loc-note">Box ini dipakai bersama ${mates.length} barang lain — cocokkan kode <b>${esc(it.c)}</b> di etiket.</span>` : ''}
      ${it.rt ? `<span class="loc-note quiet">Daftar tempel di rak ${esc(it.rt)} · no. ${it.ro}</span>` : ''}
      ${slot ? `<div class="loc-acts"><a class="btn" href="#box/${slot}">Isi box ini</a><button class="btn" data-act="relocate" data-arg="${it.c}">Pindah box</button></div>` : `<div class="loc-acts"><button class="btn primary" data-act="relocate" data-arg="${it.c}">Tetapkan box</button></div>`}
    </div>
    <div class="stock-card"><div><span class="lbl">Stok sistem</span><b>${fmt(v.stock[it.c])}</b> <small>${esc(it.u)}</small></div><div>${zoneChip(it.z)} ${classChip(it.abc, it.fsn)}</div></div>
    <div class="item-acts"><a class="act a-out" href="#ambil/${esc(it.c)}">${svg('pick')}<span>Ambil</span></a><a class="act a-in" href="#simpan/${esc(it.c)}">${svg('put')}<span>Simpan</span></a>${slot ? `<a class="act a-count" href="#hitung/${slot}">${svg('count')}<span>Hitung</span></a>` : ''}</div>
  </div><div>${mapCard(slot, 'Rute dari pintu')}</div></div>`;
}

function boxPage(slot) {
  const r = resolveCode(slot);
  if (r.kind !== 'slot') return `<a class="back" href="#beranda">‹ Cari lagi</a><div class="empty-state"><b>Box tidak ada di denah</b>${esc(slot || '')}</div>`;
  const list = contents(r.id);
  return `<a class="back" href="#beranda">‹ Cari lagi</a>
  <div class="loc-grid"><div class="loc-main">
    <div class="loc-card">
      <span class="lbl">Box</span>${tag(r.id, 'xl')}<span class="say">${sayWhere(r.id)}</span>
    </div>
    <h2 class="box-h">Isi box <small>${list.length} barang</small></h2>
    ${list.length ? `<div class="find-list">${list.map(it => `<a class="find-row" href="#barang/${esc(it.c)}"><span class="find-txt"><b>${esc(it.n)}</b><small>${esc(it.c)}</small></span><span class="find-go" aria-hidden="true">›</span></a>`).join('')}</div>` : '<div class="find-empty"><b>Box kosong</b><span>Bisa dipakai untuk barang baru atau pindahan.</span></div>'}
  </div><div>${mapCard(r.id, 'Rute dari pintu')}</div></div>`;
}

function morePage() {
  const name = operator();
  const row = (href, ic, t, sub, act = '') => `<${href ? `a href="${href}"` : `button type="button" ${act}`} class="more-row"><span class="more-ic">${svg(ic)}</span><span><b>${t}</b><small>${sub}</small></span><span class="find-go" aria-hidden="true">›</span></${href ? 'a' : 'button'}>`;
  return `<h1 class="page-h">Lainnya</h1>
  <section class="more-sec"><div class="more-list">
      ${row('', 'spark', 'Tanya Tika', 'Asisten gudang: lokasi, terambil, tugas', 'data-act="ask"')}
      ${row('#riwayat', 'hist', 'Riwayat', 'Semua catatan dari iPad, HP, Backoffice')}
      ${row('', 'scan', 'Scanner Bluetooth', 'Cara pairing & tes scanner', 'data-act="scanner-help"')}
      ${row('#katalog', 'box', 'Contoh etiket', 'Jenis kemasan & contoh barang')}
      ${row('hp.html', 'scan', 'Halaman HP', 'Pindai dengan kamera ponsel')}
      ${me?.role === 'admin' ? row('admin.html', 'ext', 'Backoffice', 'Denah, slotting, label QR, KPI') : ''}
      ${row('', 'user', name ? `Petugas: ${esc(name)}` : 'Masuk petugas', name ? 'Keluar atau ganti petugas' : 'Sesi berakhir — masuk lagi', 'data-act="choose-operator"')}
    </div></section>
  <p class="hint">${getMode() === 'server' ? 'Tersinkron dengan Backoffice dan HP.' : 'Mode perangkat — catatan hanya di perangkat ini.'} <button class="link-btn" data-act="about-name">Mengapa Lokatika?</button></p>`;
}
function stokPage(sub) {
  if (sub === 'keluar') pickSt.tab = 'keluar';
  return `<div class="page-top"><h1 class="page-h">Stok gudang</h1><p class="hint">Jumlah barang yang ada di gudang sekarang — ikut berubah setiap ambil, simpan, dan hitung.</p></div><div class="lk-wrap" id="picked">${stockView(pickSt, { me: operator() })}</div>`;
}

function relocateDialog(code) {
  const it = itemOf(code), v = view(), s = getState(), cur = v.slotOf[code];
  const empties = slotsOf(s.layout).filter(x => !(s.assign[x.code] || []).length).sort((a, b) => a.dist - b.dist).slice(0, 6);
  const d = openDialog('Pindah ke box lain', `<p style="margin-top:0">${esc(it.n)}<br><span class="muted">Sekarang di</span> ${tag(cur, 'sm')}</p>
    <form id="rl"><label class="field">Kode box tujuan<input name="to" required autocapitalize="characters" placeholder="A03-2-04" style="font-family:var(--mono)"></label>
    <p class="hint">Box kosong terdekat dari pintu:</p><div class="chips">${empties.map(e => `<button type="button" data-to="${e.code}">${e.code}</button>`).join('') || '<span class="hint">Tidak ada box kosong.</span>'}</div>
    <div class="form-foot"><button type="button" class="btn" data-close>Batal</button><button class="btn primary">Pindahkan</button></div></form>`);
  $$('[data-to]', d).forEach(b => b.onclick = () => { $('[name=to]', d).value = b.dataset.to; });
  $$('[data-close]', d).forEach(b => b.onclick = closeDialog);
  $('#rl', d).onsubmit = e => { e.preventDefault(); needOperator(async () => { try { const to = new FormData(e.target).get('to').trim().toUpperCase(); await record({ type: 'relocate', sku: code, to, slot: cur, ...who(), note: 'Dipindah dari iPad' }); closeDialog(); toast(`Dipindah ke ${to}. Jangan lupa pindahkan fisiknya.`); render(); } catch (err) { if (!authFail(err)) toast(err.message, true); } }); };
}

// ---------------- alur ambil / simpan ----------------
function chooser(kind) {
  const title = kind === 'ambil' ? 'Ambil etiket' : 'Simpan barang masuk';
  const sub = kind === 'ambil' ? 'Pilih barang yang diminta. Pindai barcode etiket atau cari namanya.' : 'Pilih barang yang datang. Sistem menunjukkan box penyimpanannya.';
  return `<a class="back" href="#beranda">‹ Menu</a><div class="steps"><span class="on"></span><span></span><span></span></div>
  <h1 class="flow-title">${title}</h1><p class="flow-sub">${sub}</p>
  <div class="searchbox">${svg('search', 'lens')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="Nama atau kode barang" value="${esc(q)}"></div>
  <div class="verify"><button class="scan-btn" data-act="scan-item" data-arg="${kind}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M7 12h10"/></svg> Pindai barcode barang</button></div>
  <div id="results">${resultsHtml(search(q, 30)).replaceAll('href="#barang/', `href="#${kind}/`)}</div>`;
}

function startFlow(kind, code) {
  if (!flow || flow.kind !== kind || flow.sku !== code) flow = { kind, sku: code, step: 2, start: performance.now(), verified: false };
}

function flowPage(kind, code) {
  const it = itemOf(code);
  if (!it) return chooser(kind);
  startFlow(kind, code);
  const v = view(), slot = kind === 'ambil' ? v.slotOf[code] : (flow.alt || placeFor(it)), stock = v.stock[code];
  flow.slot = slot;
  if (flow.step === 4) return `<div class="go-card big-ok"><div class="tick">✓</div><h1 class="flow-title">${kind === 'ambil' ? 'Pengambilan tercatat' : 'Penyimpanan tercatat'}</h1>
    <p class="flow-sub">${fmt(flow.qty)} ${esc(it.u)} ${esc(it.n)} · ${tag(slot, 'sm')}${flow.dur ? ` · waktu temu ${fmt(Math.round(flow.dur / 1000))} detik` : ''}</p>
    <div class="verify"><a class="btn primary big" href="#${kind}" data-act="reset-flow">${kind === 'ambil' ? 'Ambil barang lain' : 'Simpan barang lain'}</a><a class="btn big" href="#beranda" data-act="reset-flow">Selesai</a></div></div>`;
  const steps = `<div class="steps"><span class="done"></span><span class="${flow.step === 2 ? 'on' : 'done'}"></span><span class="${flow.step === 3 ? 'on' : ''}"></span></div>`;
  const head = `<div style="display:flex;justify-content:space-between;align-items:start;gap:12px"><div><h1 class="flow-title">${esc(it.n)}</h1><p class="flow-sub">${esc(it.c)} · stok sistem ${fmt(stock)} ${esc(it.u)} ${zoneChip(it.z)}</p></div>${kind === 'ambil' ? '<span class="timer" id="timer">0:00</span>' : ''}</div>`;
  if (!slot) return steps + head + `<div class="notice bad">Barang ini belum punya box (zona ${esc(it.z)}). Minta admin menetapkan box di backoffice, atau pilih "Pindah box" di halaman barang.</div><a class="btn" href="#barang/${code}">Buka halaman barang</a>`;
  if (flow.step === 2) return steps + head + `<div class="item-grid"><div class="go-card">
      <div class="where" style="margin-top:0"><span class="lbl">${kind === 'ambil' ? 'Menuju box' : 'Simpan ke box'}</span>${tag(slot, 'xl')}<span class="say">${sayWhere(slot)}</span></div>
      ${kind === 'simpan' && !v.slotOf[code] && !flow.alt ? '<div class="notice">Barang belum punya box. Box kosong terdekat sesuai zonanya diusulkan; box ditetapkan saat disimpan.</div>' : ''}
      ${kind === 'simpan' ? recBlock(it, slot) : ''}
      <div class="verify"><button class="scan-btn" data-act="verify-box"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M7 12h10"/></svg> Pindai label box</button><button class="btn big quiet" data-act="skip-verify">Lanjut tanpa pindai</button></div>
      <p class="hint">Memindai label box memastikan box benar sebelum jumlah dicatat.</p></div>
    <div>${mapCard(slot)}</div></div>`;
  return steps + head + `<div class="go-card" style="max-width:720px">
    ${flow.verified ? `<div class="notice ok">Box ${esc(slot)} terverifikasi lewat pindai.</div>` : `<div class="notice">Box tidak dipindai. Pastikan kode pada rak ${esc(slot)}.</div>`}
    <form id="qty-form"><label class="field">${kind === 'ambil' ? 'Jumlah diambil' : 'Jumlah masuk'}</label>
      <div class="qty"><input name="qty" type="number" inputmode="decimal" min="0" step="any" required autofocus placeholder="0"><span class="unit">${esc(it.u)}</span></div>
      <div class="chips">${[100, 500, 1000, 5000, 10000].map(n => `<button type="button" data-add="${n}">+${fmt(n)}</button>`).join('')}<button type="button" data-add="0">Nol</button></div>
      ${kind === 'simpan' ? '<label class="field" style="margin-top:16px">No. dokumen / surat jalan (opsional)<input name="ref" maxlength="60"></label>' : '<label class="field" style="margin-top:16px">Untuk (opsional)<input name="ref" maxlength="60" placeholder="No. order produksi / line"></label>'}
      <div class="form-foot"><button type="button" class="btn big" data-act="back-step">Kembali</button><button class="btn primary big">${kind === 'ambil' ? 'Catat pengambilan' : 'Catat penyimpanan'}</button></div></form></div>`;
}

function recBlock(it, slot) {
  const recs = recommendSlots(it, getState(), view(), 3);
  if (!recs.length) return '';
  return `<details class="recs" ${flow.alt ? 'open' : ''}><summary>Rekomendasi box <span>${recs.length} pilihan · ketuk untuk ganti</span></summary>
    ${recs.map(r => `<button type="button" class="rec ${r.code === slot ? 'on' : ''}" data-act="pick-rec" data-arg="${r.code}">${tag(r.code, 'sm')}<span><b>${r.fixed ? 'Box tetap' : 'Alternatif'}</b><small>${r.why.map(esc).join(' · ')}</small></span>${r.code === slot ? '<em>dipilih</em>' : ''}</button>`).join('')}
    <p class="hint">Pakai alternatif bila box tetap penuh secara fisik. Barang akan dipindah ke box pilihan saat dicatat.</p></details>`;
}

// ---------------- hitung ----------------
function countPage(slot) {
  const s = getState(), v = view();
  if (!slot) return `<a class="back" href="#beranda">‹ Menu</a><div class="steps"><span class="on"></span><span></span></div><h1 class="flow-title">Hitung box</h1><p class="flow-sub">Pindai label box atau ketik kodenya. Semua SKU di box akan ditampilkan.</p>
    <div class="go-card"><form id="slot-form" class="scan-form"><input name="slot" autocapitalize="characters" placeholder="A03-2-04" aria-label="Kode box"><button class="btn primary">Buka box</button></form>
    <div class="verify"><button class="scan-btn" data-act="scan-box-count"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M7 12h10"/></svg> Pindai label box</button></div></div>`;
  const list = contents(slot);
  return `<a class="back" href="#hitung">‹ Box lain</a><div class="steps"><span class="done"></span><span class="on"></span></div>
  <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">${tag(slot, 'lg')}<span class="say">${sayWhere(slot)}</span></div>
  <div class="go-card" style="margin-top:16px">${list.length ? `<form id="count-form"><div class="count-row" style="border-top:0;font-size:13px;color:var(--ink-3);font-weight:600"><span class="nmcol">Barang</span><span class="t-right">Sistem</span><span class="t-right">Hasil hitung</span><span>Kondisi</span></div>
    ${list.map(it => `<div class="count-row"><div class="nmcol"><b>${esc(it.n)}</b><small class="muted" style="display:block">${esc(it.c)} · ${esc(it.u)}</small></div><span class="sys">${fmt(v.stock[it.c])}</span><input name="${it.c}" type="number" inputmode="decimal" min="0" step="any" placeholder="—" aria-label="Hasil hitung ${esc(it.n)}"><select class="cond-sel" name="cond:${it.c}" aria-label="Kondisi ${esc(it.n)}">${Object.entries(CONDITIONS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>`).join('')}
    <p class="hint">Isi hanya baris yang dihitung. Selisih langsung menyesuaikan stok sistem dan masuk KPI akurasi. Pilih kondisi bila barang berdebu, basah, atau rusak — muncul di Rekomendasi backoffice.</p>
    <div class="form-foot"><button class="btn primary big">Simpan hasil hitung</button></div></form>` : '<div class="empty-state"><b>Box kosong</b>Tidak ada SKU yang ditetapkan di box ini.</div>'}</div>`;
}

// ---------------- peta ----------------
function mapPage(segId, slot) {
  const s = getState(), v = view(), seg = s.layout.segments.find(g => g.id === segId) || s.layout.segments.find(g => g.id === 'F1');
  return `<div class="hello" style="margin-bottom:12px"><div><h1>Peta gudang</h1><p>Ketuk rak untuk melihat box. Warna menunjukkan zona penyimpanan.</p></div></div>
  <div class="map-page"><div class="mapcard">${floorSvg({ layout: s.layout, zones: bayZones(s.assign, v.byCode), selected: seg.id, target: slot || null, showRoute: !!slot })}
    <div class="legend" style="margin-top:10px"><span><i style="background:var(--z1)"></i>Z1 akses utama</span><span><i style="background:var(--z2)"></i>Z2 reguler</span><span><i style="background:var(--z3)"></i>Z3 lambat</span><span><i style="background:var(--z4)"></i>Z4 tinjauan</span><span><i style="background:var(--tag)"></i>Pintu</span></div></div>
  <div class="side"><div class="mapcard"><h3>Rak ${esc(seg.rack)} · bay ${seg.from}–${seg.to} · ${seg.levels} tingkat × ${seg.boxes} box</h3>${elevation(seg, { assign: s.assign, byCode: v.byCode, stock: v.stock, target: slot })}</div></div></div>`;
}

function boxDialog(slot) {
  const v = view(), list = contents(slot);
  const d = openDialog(`Box ${esc(slot)}`, `<p style="margin-top:0">${sayWhere(slot)}</p>
    ${list.length ? list.map(it => `<a class="rowlink" href="#barang/${it.c}" data-close-nav>${zoneChip(it.z)}<div><div class="nm">${esc(it.n)}</div><div class="sub">${esc(it.c)} · ${fmt(v.stock[it.c])} ${esc(it.u)}</div></div><span>›</span></a>`).join('') : '<div class="empty-state"><b>Box kosong</b>Bisa dipakai untuk barang baru atau pindahan.</div>'}
    <div class="form-foot"><a class="btn primary" href="#box/${slot}" data-close-nav>Buka box</a></div>`);
  $$('[data-close-nav]', d).forEach(a => a.addEventListener('click', () => closeDialog()));
}

// ---------------- riwayat ----------------
function historyPage() {
  const s = getState(), me = operator();
  const all = s.tx.filter(t => inPeriod(t, histSt) && (!histSt.type || t.type === histSt.type)), rows = all.slice(0, 300);
  return `<a class="back" href="#beranda">‹ Menu</a><div class="hello"><div><h1>Riwayat</h1><p>${fmt(all.length)} catatan · ${esc(periodLabel(histSt))}${all.length > 300 ? ' · 300 terbaru ditampilkan, file berisi semua' : ''}${me ? ` · milik ${esc(me)} ditandai` : ''}.</p></div></div>
  <div id="hist-ctl">${periodControls(histSt, 'h', `<div class="lk-period-r"><select class="lk-sel" data-htype aria-label="Jenis kegiatan"><option value="">Semua kegiatan</option>${Object.entries(TX).map(([k, t]) => `<option value="${k}" ${histSt.type === k ? 'selected' : ''}>${t}</option>`).join('')}</select>${exportButtons('h')}</div>`)}</div>
  <div class="block" style="padding:6px 6px 0">${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Kegiatan</th><th>Barang</th><th class="t-right">Jumlah</th><th>Box</th><th>Petugas</th></tr></thead><tbody>
  ${rows.map(t => { const it = itemOf(t.sku); return `<tr class="click" data-href="#barang/${t.sku}"><td>${when(t.at)}</td><td>${TX[t.type]}${t.type === 'out' && t.verified ? ' <span class="pill ok">dipindai</span>' : ''}${t.type === 'count' && t.d ? ` <span class="pill warn">selisih ${fmt(t.d)}</span>` : ''}</td><td>${esc(it?.n || t.sku)}<small>${esc(t.sku)}</small></td><td class="t-right num">${t.type === 'relocate' ? '—' : fmt(t.qty)} <small>${esc(t.unit)}</small></td><td>${tag(t.type === 'relocate' ? t.to : t.slot, 'sm')}</td><td>${t.by === me ? `<b>${esc(t.by)}</b>` : esc(t.by)}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty-state"><b>Belum ada catatan</b>Mulai dari Ambil atau Simpan.</div>'}</div>`;
}

// ---------------- render & event ----------------
function render() {
  clearInterval(tick);
  route = (location.hash.slice(1) || 'beranda').split('/').map(decodeURIComponent);
  const [r, a, b] = route;
  if (!(flow && flow.kind === r && flow.sku === a)) flow = null;
  document.body.classList.toggle('on-home', r === 'beranda' || r === 'cari');
  document.body.classList.toggle('tika-mini', !(r === 'beranda' || r === 'cari' || r === 'lainnya'));
  chrome();
  const pages = { beranda: home, cari: home, barang: () => itemPage(a), box: () => boxPage(a), lainnya: morePage, ambil: () => a ? flowPage('ambil', a) : chooser('ambil'), simpan: () => a ? flowPage('simpan', a) : chooser('simpan'), hitung: () => countPage(a), peta: () => mapPage(a, b), riwayat: historyPage, katalog: () => katalogPage(a), stok: () => stokPage(a), terambil: () => stokPage('keluar') };
  $('#main').innerHTML = (pages[r] || home)();
  document.title = `${TITLES[r] || 'Cari'} · Lokatika`;
  if (flow?.kind === 'ambil' && flow.step < 4 && $('#timer')) {
    const upd = () => { const s = Math.floor((performance.now() - flow.start) / 1000); const t = $('#timer'); if (t) t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    upd(); tick = setInterval(upd, 1000);
  }
  bindPage();
  try { const pf = JSON.parse(sessionStorage.getItem('lokatika-prefill') || 'null'); const qi = $('[name=qty]'); if (pf && qi && flow && pf.sku === flow.sku) { qi.value = pf.qty; sessionStorage.removeItem('lokatika-prefill'); } } catch {}
}

function bindPage() {
  const hc = $('#hist-ctl');
  if (hc) {
    bindPeriod(hc, 'h', histSt, render);
    const sel = hc.querySelector('[data-htype]'); if (sel) sel.onchange = () => { histSt.type = sel.value; render(); };
    hc.querySelectorAll('[data-hexp]').forEach(b => b.onclick = () => { const r = getState().tx.filter(t => inPeriod(t, histSt) && (!histSt.type || t.type === histSt.type)); if (!r.length) return toast('Tidak ada catatan pada periode ini.'); exportTx(r, histSt, b.dataset.hexp); toast(`${fmt(r.length)} catatan disimpan.`); });
  }
  if ($('#picked')) bindStock($('#picked'), pickSt, () => { const y = window.scrollY; render(); window.scrollTo(0, y); }, c => go('barang/' + c), operator());
  const ab = $('#askbar');
  if (ab) ab.onsubmit = e => { e.preventDefault(); const t = $('#q').value.trim(); if (t) tika?.open(t); };
  const qi = $('#q');
  // Enter di kolom cari: langsung buka bila hasilnya jelas (kode box / kode barang / satu hasil).
  if (qi && ['beranda', 'cari'].includes(route[0])) qi.onkeydown = e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const t = homeTerm(qi.value), r = resolveCode(t), list = search(t, 2);
    if (r.kind === 'slot') return go(`box/${r.id}`);
    if (r.kind === 'item') return go(`barang/${r.id}`);
    if (list.length === 1) return go(`barang/${list[0].c}`);
    qi.blur();
  };
  if (qi) qi.oninput = () => {
    q = qi.value; const r = route[0];
    $('#results').innerHTML = ['beranda', 'cari'].includes(r) ? findResults() : resultsHtml(search(q, 30)).replaceAll('href="#barang/', `href="#${r}/`);
    const rest = $('#home-rest'); if (rest) rest.hidden = !!q.trim();
  };
  $$('.floor .seg').forEach(g => g.addEventListener('click', () => go(`peta/${g.dataset.seg}`)));
  $$('.box[data-slot]').forEach(b => b.addEventListener('click', () => boxDialog(b.dataset.slot)));
  $$('tr[data-href]').forEach(tr => tr.onclick = () => go(tr.dataset.href.slice(1)));
  $$('[data-add]').forEach(b => b.onclick = () => { const i = $('[name=qty]'); i.value = b.dataset.add === '0' ? 0 : (Number(i.value || 0) + Number(b.dataset.add)); });
  const qf = $('#qty-form');
  if (qf) qf.onsubmit = e => { e.preventDefault(); const f = new FormData(qf); needOperator(async () => {
    try {
      const it = itemOf(flow.sku), qty = Number(f.get('qty'));
      const dur = flow.kind === 'ambil' ? performance.now() - flow.start : undefined;
      if (flow.kind === 'simpan' && view().slotOf[it.c] !== flow.slot) await record({ type: 'relocate', sku: it.c, to: flow.slot, slot: view().slotOf[it.c] || '', ...who(), note: view().slotOf[it.c] ? 'Pindah ke box rekomendasi saat penyimpanan' : 'Box ditetapkan saat penyimpanan pertama' });
      await record({ type: flow.kind === 'ambil' ? 'out' : 'in', sku: it.c, qty, ...who(), slot: flow.slot, ref: f.get('ref') || '', dur, verified: flow.verified });
      Object.assign(flow, { step: 4, qty, dur }); render();
    } catch (err) { if (!authFail(err)) toast(err.message, true); } }); };
  const sf = $('#slot-form');
  if (sf) sf.onsubmit = e => { e.preventDefault(); const r = resolveCode(new FormData(sf).get('slot')); if (r.kind === 'slot') go(`hitung/${r.id}`); else toast('Kode box tidak ada di denah. Format: A03-2-04', true); };
  const cf = $('#count-form');
  if (cf) cf.onsubmit = e => { e.preventDefault(); const fd = new FormData(cf), entries = [...fd].filter(([k, v]) => !k.startsWith('cond:') && String(v).trim() !== ''); if (!entries.length) return toast('Isi minimal satu hasil hitung.', true);
    needOperator(async () => { try { let diff = 0; for (const [sku, v] of entries) { const r = await record({ type: 'count', sku, qty: Number(v), ...who(), slot: route[1], cond: fd.get('cond:' + sku) || 'ok' }); if (r.d) diff++; } toast(`${entries.length} SKU dihitung · ${diff} ada selisih.`); go('hitung'); } catch (err) { if (!authFail(err)) toast(err.message, true); } }); };
}

function handleScan(code, purpose) {
  const r = resolveCode(code);
  if (purpose === 'verify') {
    if (r.kind === 'slot' && r.id === flow.slot) { flow.verified = true; flow.step = 3; toast('Box cocok.'); return render(); }
    return toast(r.kind === 'slot' ? `Box salah: ${r.id}. Seharusnya ${flow.slot}.` : 'Itu bukan label box. Pindai QR pada label kuning box.', true);
  }
  if (purpose === 'ambil' || purpose === 'simpan') { if (r.kind === 'item') return go(`${purpose}/${r.id}`); return toast('Barcode belum terhubung ke barang. Admin bisa menautkannya di backoffice.', true); }
  if (purpose === 'count') { if (r.kind === 'slot') return go(`hitung/${r.id}`); return toast('Pindai label box, bukan barcode barang.', true); }
  if (r.kind === 'item') return go(`barang/${r.id}`);
  if (r.kind === 'slot') return go(`box/${r.id}`);
  if (r.kind === 'rack') { const seg = getState().layout.segments.find(g => g.rack === r.id); return go(`peta/${seg?.id || ''}`); }
  toast(`Kode ${code} belum terdaftar.`, true);
}

// ---------------- scanner Bluetooth (global) ----------------
function flashScanner(code) {
  const c = $('#scanner-chip'); if (!c) return;
  c.classList.add('hit'); c.querySelector('span').textContent = code.length > 14 ? code.slice(0, 14) + '…' : code;
  clearTimeout(flashScanner.t); flashScanner.t = setTimeout(() => { c.classList.remove('hit'); c.querySelector('span').textContent = 'Scanner'; }, 2200);
}
onScan(code => {
  flashScanner(code);
  if (window.__scanSink) return window.__scanSink(code);           // dialog pemindai kamera sedang terbuka
  if (document.activeElement?.closest('.tika-panel')) return;
  if ($('#dialog')?.open) closeDialog();
  const [r, a] = route;
  if ((r === 'ambil' || r === 'simpan') && flow && flow.step === 2) return handleScan(code, 'verify');
  if ((r === 'ambil' || r === 'simpan') && !a) return handleScan(code, r);
  if (r === 'hitung' && !a) return handleScan(code, 'count');
  if ((r === 'ambil' || r === 'simpan') && flow?.step === 3) {
    const x = resolveCode(code);
    if (x.kind === 'slot' && x.id === flow.slot) { flow.verified = true; render(); return toast('Box terverifikasi.'); }
    if (x.kind === 'item' && x.id === flow.sku) return toast('Barang cocok dengan tugas ini.');
    return toast(x.kind === 'item' ? `Barang berbeda (${x.id}). Selesaikan atau batalkan tugas ini dulu.` : `Box ${x.id || code} bukan box tugas ini (${flow.slot}).`, true);
  }
  handleScan(code);
});

function scannerHelp() {
  const ls = lastScanned();
  openDialog('Scanner Bluetooth', `<ol class="steps-list"><li><b>Nyalakan scanner</b> dan pastikan mode <b>HID / keyboard</b> (lihat manual scanner, biasanya barcode setelan "Bluetooth HID").</li><li>Di iPad: <b>Pengaturan → Bluetooth</b> → pilih nama scanner sampai tersambung.</li><li>Atur akhiran scan <b>Enter (CR)</b> — umumnya sudah bawaan.</li><li>Kembali ke Lokatika, langsung pindai. Tidak perlu mengetuk kolom apa pun.</li></ol>
   <div class="scan-test"><b>Tes scanner</b><span>${ls ? `Terakhir terbaca: <code>${esc(ls.code)}</code> · ${ls.at.toLocaleTimeString('id-ID')}` : 'Pindai label box atau barcode etiket sekarang…'}</span></div>
   <p class="hint">Tips: saat scanner tersambung, keyboard layar iPad tersembunyi. Ketuk ikon keyboard di pojok bawah bila perlu mengetik. Kamera tetap bisa dipakai lewat tombol Pindai.</p>`);
}

// ---------------- Tanya Lokatika ----------------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, arg = b.dataset.arg;
  if(a==='about-name')aboutName();
  if (a === 'ask') { e.preventDefault(); tika?.open(arg || ''); }
  if (a === 'scanner-help') scannerHelp();
  if (a === 'pick-rec') { flow.alt = arg; render(); }
  if (a === 'choose-operator') accountDialog();
  if (a === 'scan') openScanner(c => handleScan(c));
  if (a === 'clear') { q = ''; render(); $('#q')?.focus(); }
  if (a === 'scan-item') openScanner(c => handleScan(c, arg), 'Pindai barcode barang');
  if (a === 'verify-box') openScanner(c => handleScan(c, 'verify'), `Pindai label box ${flow?.slot || ''}`);
  if (a === 'skip-verify') { flow.verified = false; flow.step = 3; render(); }
  if (a === 'back-step') { flow.step = 2; render(); }
  if (a === 'reset-flow') { flow = null; q = ''; }
  if (a === 'scan-box-count') openScanner(c => handleScan(c, 'count'), 'Pindai label box');
  if (a === 'count-item') { const s = view().slotOf[arg]; if (s) go(`hitung/${s}`); else toast('Barang belum punya box.', true); }
  if (a === 'relocate') relocateDialog(arg);
  if (a === 'clear-recent') { forget(); render(); }
});
window.addEventListener('hashchange', () => { if (!/^#(ambil|simpan)/.test(location.hash)) q = ''; render(); window.scrollTo(0, 0); });
onChange(() => { if (!$('#dialog')?.open && !document.activeElement?.matches('input,textarea,select')) render(); });

setClient('ipad');
mountSync($('#sync-pill'));
Promise.all([window.__session || currentSession(), boot()]).then(([s]) => {
  me = s || me; if (!me) return;
  mountAccount($('#acct'), me, { loginPage: 'masuk.html', links: [['hp.html', 'Buka halaman HP'], ...(me.role === 'admin' ? [['admin.html', 'Buka Backoffice']] : [])] });
  const p = new URLSearchParams(location.search);
  tika = mountTika({ who: operator });
  render();
  const code = p.get('loc') || p.get('sku');
  if (code) { history.replaceState(null, '', location.pathname + location.hash); handleScan(code); }
}).catch(err => { $('#main').innerHTML = `<div class="empty-state"><b>Lokatika belum bisa dibuka</b>${esc(err.message)}</div>`; });
