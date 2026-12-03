// Lokatika Kendali — backoffice: KPI, denah & slotting, master SKU, label QR, transaksi, pengaturan.
import { boot, view, getState, getData, getMode, onChange, mutate, replaceState, freshState, itemOf, contents, logEvent, record, TX, search, setClient, getStatus, onStatus } from './store.js';
import { mountSync } from './syncbar.js';
import { $, $$, esc, fmt, pct, when, today, tag, zoneChip, classChip, bayZones, floorSvg, elevation, openDialog, closeDialog, toast, qrSvg, download, csv } from './ui.js';
import { slotsOf, parseSlot, validateLayout, defaultLayout, pad, PLAN } from './layout.js';
import { catalogStats, skuLabels, qrTarget, labelBatch } from './catalog.js';
import { actions, CYCLE_DAYS, orderCheck, orderLists, CONDITIONS, ORDER_DEFAULT } from './advisor.js';
import { logout, changePassword, listUsers, saveUser, removeUser, staticAccounts, staticEntry, staticFile, ROLES, MIN_PASS, validUser } from './auth.js';
import { autoSlot, reslotHot, fillMissing, travelKpi, needsSlot, dedicated, ZONES, skuIndex, slotZone, slotByRack, rackAdvice, homeOf } from './slotting.js';

const I = {
  kpi: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  sku: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 9h17M9 9v11"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>',
  tx: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  ipad: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
};
I.cart = '<path d="M3 4h2.5l2.2 10.5a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.5-1.1L21 8H6.3"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>';
I.bulb = '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>';
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const NAV = [['ringkasan', 'kpi', 'Ringkasan KPI'], ['denah', 'map', 'Denah & slotting'], ['rekomendasi', 'bulb', 'Rekomendasi'], ['pesan', 'cart', 'Cek sebelum pesan'], ['sku', 'sku', 'SKU & ABC-FSN'], ['label', 'qr', 'Label QR'], ['transaksi', 'tx', 'Transaksi'], ['pengaturan', 'cog', 'Pengaturan & data']];
// Pengelompokan visual menu; urutan route dan ID menu tetap sama.
const NAV_GROUPS = [
  { title: 'OVERVIEW', ids: ['ringkasan', 'denah'] },
  { title: 'PERENCANAAN', ids: ['rekomendasi', 'pesan'] },
  { title: 'OPERASIONAL', ids: ['sku', 'label', 'transaksi'] },
  { title: 'SISTEM', ids: ['pengaturan'] },
];
const NAV_HINT = {
  ringkasan: 'Pantau ringkasan dan indikator gudang', denah: 'Atur denah serta lokasi box',
  rekomendasi: 'Tinjau rekomendasi penempatan', pesan: 'Periksa kebutuhan pembelian',
  sku: 'Kelola master SKU dan klasifikasi', label: 'Cetak dan kelola label QR',
  transaksi: 'Lihat aktivitas dan histori', pengaturan: 'Akun, konfigurasi, dan data',
};
// Nama admin pada log & transaksi = akun yang sedang masuk.
const adminName = () => session?.nama || session?.user || 'Admin';

let route = 'ringkasan', ui = { oq: '', seg: 'F1', edit: false, page: 1, q: '', zone: '', abc: '', fsn: '', cat: '', sort: 'tor', lblRack: 'all', lblOnly: true, lblKind:'sku', lblQ:'', lblActive:'all', lblPage:1, lblSize:24, txType: '', txQ: '' }, info = null, session = null;

// ====================== KPI ======================
function analysis() {
  const v = view(), s = getState(), items = v.items;
  const pcs = items.filter(i => i.u === 'PCS');
  const outP = pcs.reduce((t, i) => t + i.x, 0), avgP = pcs.reduce((t, i) => t + (i.o + i.k) / 2, 0), closeP = pcs.reduce((t, i) => t + i.k, 0);
  const aP = pcs.filter(i => i.abc === 'A'), aOut = aP.reduce((t, i) => t + i.x, 0);
  const z = k => items.filter(i => i.z === k).length;
  const need = items.filter(needsSlot), slotted = need.filter(i => v.slotOf[i.c]).length;
  const before = items.filter(i => i.ar || i.gr).length;
  const used = Object.values(s.assign).filter(l => l.length).length, total = v.slots.length;
  const dedBoxes = Object.values(s.assign).filter(l => l.some(c => v.byCode.get(c) && dedicated(slotZone(v.byCode.get(c))))).length;
  const z3Boxes = used - dedBoxes, z3Sku = items.filter(i => i.z === 'Z3' && v.slotOf[i.c]).length;
  return {
    sku: items.length, moving: items.filter(i => i.x > 0).length, outP, avgP, closeP, tor: outP / avgP * 365 / getData().meta.days, doi: closeP / (outP / getData().meta.days),
    aCount: aP.length, aShare: aOut / outP, pcsCount: pcs.length,
    z1: z('Z1'), z2: z('Z2'), z3: z('Z3'), z4: z('Z4'), z0: z('Z0'),
    need: need.length, slotted, before, travel: travelKpi(items, s.layout, s.assign), used, total, dedBoxes, z3Boxes, z3PerBox: z3Boxes ? z3Sku / z3Boxes : 0,
  };
}

function ops(days = 7) {
  const s = getState(), since = Date.now() - days * 864e5, tx = s.tx.filter(t => new Date(t.at).getTime() >= since);
  const picks = tx.filter(t => t.type === 'out'), timed = picks.filter(t => t.dur > 0 && t.dur < 30 * 60e3);
  const counts = tx.filter(t => t.type === 'count'), tol = Number(s.settings.tolerance || 0);
  const exact = counts.filter(t => Math.abs(t.d) <= tol * Math.max(1, t.sys || 0) / 100 || t.d === 0);
  return {
    tx: tx.length, picks: picks.length, puts: tx.filter(t => t.type === 'in').length, moves: tx.filter(t => t.type === 'relocate').length,
    adj: tx.filter(t => t.type === 'adjust').length, counts: counts.length,
    findAvg: timed.length ? timed.reduce((a, t) => a + t.dur, 0) / timed.length / 1000 : null,
    findMed: timed.length ? [...timed].sort((a, b) => a.dur - b.dur)[Math.floor(timed.length / 2)].dur / 1000 : null,
    verified: picks.length ? picks.filter(t => t.verified).length / picks.length : null,
    ira: counts.length ? exact.length / counts.length : null,
    ops: [...new Set(tx.map(t => t.by))].length,
  };
}

function perDay(days = 14) {
  const s = getState(), out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
    const e = new Date(d); e.setDate(e.getDate() + 1);
    const list = s.tx.filter(t => { const x = new Date(t.at); return x >= d && x < e; });
    out.push({ d, n: list.length, out: list.filter(t => t.type === 'out').length, in: list.filter(t => t.type === 'in').length });
  }
  return out;
}

const kpi = (label, val, note, extra = '', hero = false) => `<div class="kpi ${hero ? 'hero' : ''}"><span class="k-label">${label}</span><span class="k-val">${val}</span>${extra}<span class="k-note">${note}</span></div>`;

function paretoChart() {
  const list = view().items.filter(i => i.u === 'PCS' && i.x > 0).sort((a, b) => b.x - a.x);
  const total = list.reduce((t, i) => t + i.x, 0);
  let cum = 0; const pts = list.map((it, i) => { cum += it.x; return { i, it, c: cum / total }; });
  const W = 640, H = 250, L = 42, R = 14, T = 14, B = 34, n = pts.length;
  const x = i => L + (i + 0.5) / n * (W - L - R), y = c => T + (1 - c) * (H - T - B);
  const ia = pts.findIndex(p => p.it.abc !== 'A'), ib = pts.findIndex(p => p.it.abc === 'C');
  const path = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.c).toFixed(1)}`).join('');
  const hits = pts.map(p => `<rect class="hit-zone" x="${x(p.i) - (W - L - R) / n / 2}" y="${T}" width="${(W - L - R) / n}" height="${H - T - B}" data-tip="<b>#${p.i + 1} ${esc(p.it.n)}</b><br>Keluar ${fmt(p.it.x)} PCS · kelas ${p.it.abc}<br>Kumulatif ${pct(p.c)}"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kurva Pareto pengeluaran PCS 13 bulan">
    <rect class="band-a" x="${L}" y="${T}" width="${x(ia) - L}" height="${H - T - B}"/><rect class="band-b" x="${x(ia)}" y="${T}" width="${x(ib) - x(ia)}" height="${H - T - B}"/>
    ${[0, .25, .5, .75, 1].map(c => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(c)}" y2="${y(c)}"/><text x="${L - 8}" y="${y(c) + 4}" text-anchor="end">${c * 100}%</text>`).join('')}
    <line class="thr" x1="${L}" x2="${W - R}" y1="${y(.8)}" y2="${y(.8)}"/><line class="thr" x1="${L}" x2="${W - R}" y1="${y(.95)}" y2="${y(.95)}"/>
    <text class="lbl" x="${(L + x(ia)) / 2}" y="${H - 12}" text-anchor="middle">A · ${ia} SKU</text><text class="lbl" x="${(x(ia) + x(ib)) / 2 + 14}" y="${H - 12}" text-anchor="middle">B · ${ib - ia}</text><text class="lbl" x="${(x(ib) + W - R) / 2}" y="${H - 12}" text-anchor="middle">C · ${n - ib} SKU (keluar &gt; 0)</text>
    <path class="line" d="${path}"/>${hits}</svg>`;
}

function activityChart() {
  const d = perDay(14), max = Math.max(4, ...d.map(x => x.n));
  const W = 640, H = 200, L = 34, R = 8, T = 10, B = 30, bw = (W - L - R) / d.length;
  const y = v => T + (1 - v / max) * (H - T - B);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Transaksi per hari, 14 hari terakhir">
    ${[0, .5, 1].map(f => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end">${Math.round(max * f)}</text>`).join('')}
    ${d.map((x, i) => `<rect class="bar" x="${L + i * bw + 3}" y="${y(x.n)}" width="${bw - 6}" height="${Math.max(0, H - B - y(x.n))}" rx="4"/>
      <rect class="hit-zone" x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" data-tip="<b>${x.d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' })}</b><br>${x.n} transaksi · ${x.out} ambil · ${x.in} masuk"/>
      ${i % 2 === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - 10}" text-anchor="middle">${x.d.getDate()}/${x.d.getMonth() + 1}</text>` : ''}`).join('')}</svg>`;
}

function matrix() {
  const items = view().items.filter(i => i.u === 'PCS'), cell = (a, f) => items.filter(i => i.abc === a && i.fsn === f).length;
  const vals = ['A', 'B', 'C'].flatMap(a => ['F', 'S', 'N', 'D'].map(f => cell(a, f))), max = Math.max(...vals);
  const bg = n => n === 0 ? 'var(--surface-2)' : `color-mix(in srgb, var(--z1) ${Math.round(18 + 82 * Math.log1p(n) / Math.log1p(max))}%, var(--surface))`;
  const fg = n => n && Math.log1p(n) / Math.log1p(max) > .5 ? '#fff' : 'var(--ink)';
  return `<div class="heat"><span></span>${['F · fast', 'S · slow', 'N · lambat', 'D · dead'].map(h => `<span class="h">${h}</span>`).join('')}
    ${['A', 'B', 'C'].map(a => `<span class="h">${a}</span>${['F', 'S', 'N', 'D'].map(f => { const n = cell(a, f); return `<div class="c" style="background:${bg(n)};color:${fg(n)}" data-tip="ABC ${a} × FSN ${f}: ${n} SKU (PCS)"><b>${fmt(n)}</b><span>${a}-${f}</span></div>`; }).join('')}`).join('')}</div>
    <p class="hint">Satuan PCS (${fmt(items.length)} SKU). Warna makin gelap = makin banyak SKU (skala log).</p>`;
}

function zoneBars(A) {
  const rows = [['Z1', A.z1], ['Z2', A.z2], ['Z3', A.z3], ['Z4', A.z4], ['Z0', A.z0]], max = Math.max(...rows.map(r => r[1]));
  return `<div class="hbars">${rows.map(([z, n]) => `<div class="hbar" data-tip="${esc(ZONES[z].name)}: ${esc(ZONES[z].rule)}"><span>${zoneChip(z)} ${esc(ZONES[z].name.split('·')[1] || '')}</span><span class="tr"><i style="width:${Math.max(1.5, n / max * 100)}%;background:var(--${z.toLowerCase()})"></i></span><span class="v">${fmt(n)}</span></div>`).join('')}</div>`;
}

// ---- operasional langsung: perangkat tersambung + transaksi terbaru (sinkron dari iPad & HP) ----
const presence = { list: [], loaded: false };
const DEV = { backoffice: 'Backoffice', ipad: 'iPad', hp: 'HP', web: 'Peramban' };
async function loadPresence() {
  if (getMode() !== 'server') return;
  try { const r = await fetch('api/presence', { cache: 'no-store', credentials: 'same-origin' }); if (r.ok) { presence.list = (await r.json()).devices || []; presence.loaded = true; const el = document.getElementById('live-devices'); if (el) el.innerHTML = devicesHtml(); } } catch {}
}
function devicesHtml() {
  if (getMode() !== 'server') return '<p class="hint">Mode perangkat: daftar perangkat aktif hanya tersedia saat server sinkron aktif.</p>';
  if (!presence.loaded) return '<p class="hint">Memuat perangkat…</p>';
  if (!presence.list.length) return '<p class="hint">Belum ada perangkat lain yang aktif dalam 2 menit terakhir.</p>';
  return `<ul class="live-list">${presence.list.map(d => `<li><span class="live-dev ${esc(d.dev)}">${esc(DEV[d.dev] || d.dev)}</span><b>${esc(d.nama || d.user)}</b><small>${d.role === 'admin' ? 'Admin' : 'Petugas'} · ${d.ago < 10 ? 'aktif sekarang' : `${d.ago} dtk lalu`}</small></li>`).join('')}</ul>`;
}
function livePanel() {
  const tx = getState().tx.slice(0, 6);
  const rows = tx.map(t => { const it = itemOf(t.sku); return `<li><span class="live-type t-${esc(t.type)}">${esc(TX[t.type] || t.type)}</span><b>${esc(it?.n || t.sku)}</b><small>${esc(t.by)} · ${t.slot ? esc(t.slot) + ' · ' : ''}${t.type === 'relocate' ? '→ ' + esc(t.to) : fmt(Math.abs(t.d || t.qty || 0)) + ' ' + esc(t.unit || '')} · ${new Date(t.at).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></li>`; }).join('');
  return `<div class="live-grid"><section class="panel live"><header><h2><span class="live-dot" aria-hidden="true"></span>Perangkat tersambung</h2><p>Backoffice, iPad, dan HP yang memakai data yang sama.</p></header><div class="pad" id="live-devices">${devicesHtml()}</div></section>
  <section class="panel live"><header><h2>Aktivitas terbaru</h2><p>Langsung dari iPad &amp; HP · <a href="#transaksi">lihat semua</a></p></header><div class="pad">${rows ? `<ul class="live-list">${rows}</ul>` : '<p class="hint">Belum ada transaksi. Catat ambil/simpan dari iPad atau HP, lalu lihat muncul di sini.</p>'}</div></section></div>`;
}

function dashboard() {
  const A = analysis(), O = ops(7), s = getState(), v = view();
  const C=catalogStats(v.items,s.assign,v.slots);
  const cutTxt = `${pct(A.travel.cut, 0)} lebih dekat`;
  return `
  <div class="dashboard-intro"><div><span class="eyebrow">GUDANG ETIKET / MUSTAKA RANI</span><h2>Seluruh SKU, dalam satu kendali.</h2><p>Jumlah master dan kesiapan label mengikuti data yang tersedia.</p></div><a class="btn primary" href="#label">Buat label QR ↗</a></div>
  ${livePanel()}
  <div class="kpis catalog-kpis">
   ${kpi('Total SKU unik',fmt(C.total),`${fmt(getData().meta.movementRows)} dari stock movement + ${fmt(getData().meta.newItems)} tambahan awal. Hitungan mengikuti master saat ini.`, '',true)}
   ${kpi('QR identitas SKU tersedia',fmt(C.labels),'Satu kode QR untuk setiap SKU, termasuk SKU tanpa box.',`<a href="#label" class="k-link">Buka seluruh label →</a>`)}
   ${kpi('SKU aktif dalam master',fmt(C.active),`${fmt(C.total-C.active)} nonaktif. Berbeda dengan status bergerak/tidak bergerak 13 bulan.`)}
   ${kpi('Petunjuk lokasi dari sumber',fmt(C.sourceMapped),`${pct(C.sourceMapped/C.total)} dari total master memiliki petunjuk rak. Bukan jaminan lokasi fisik terverifikasi.`)}
  </div>
  <div class="data-note"><b>Dasar perhitungan</b><span>SKU ≠ jumlah stok ≠ jumlah box. ${fmt(C.total)} SKU mencakup ${C.units.length} satuan; kuantitas antar-satuan tidak dijumlahkan. Label SKU tidak menetapkan lokasi fisik.</span></div>
  <details class="analysis-details" open><summary>Analisis ${esc(getData().meta.period)} & layout usulan <span>Angka rancangan, belum menjadi bukti efisiensi lapangan</span></summary>
  <div class="kpis">
    ${kpi('Estimasi jarak ambil', `${fmt(Math.round(A.travel.avg))}<small>satuan denah</small>`, `Rata-rata pintu → box untuk ${A.travel.n} SKU yang keluar dalam 13 bulan. Penyimpanan acak: ${fmt(Math.round(A.travel.random))}.`, `<span class="k-delta good">▼ ${cutTxt}</span><div class="compare"><span class="bar-c"><i style="width:${(A.travel.avg / A.travel.random * 100).toFixed(1)}%"></i></span></div>`, true)}
    ${kpi('Cakupan lokator usulan', pct(A.slotted / A.need, 1), `${fmt(A.slotted)} dari ${fmt(A.need)} SKU yang perlu box sudah punya kode lokator. Sebelumnya hanya ${fmt(A.before)} SKU punya petunjuk rak (${pct(A.before / A.sku)}).`, `<div class="meter"><i style="width:${A.slotted / A.need * 100}%"></i></div>`)}
    ${kpi('Konsentrasi Pareto', pct(A.aShare, 0), `Pengeluaran PCS 13 bulan berasal dari ${A.aCount} SKU kelas A (${pct(A.aCount / A.pcsCount)} SKU PCS).`)}
    ${kpi('Dead stock (D)', pct(A.z4 / A.sku, 1), `${fmt(A.z4)} SKU tidak keluar sama sekali 13 bulan, masih bersaldo → Zona 4 tinjauan.`)}
  </div>
  <div class="kpis" style="margin-top:14px">
    ${kpi('Perputaran stok (PCS)', `${fmt(A.tor.toFixed(2))}<small>× / tahun</small>`, `Keluar ${fmt(A.outP)} PCS ÷ rata-rata stok ${fmt(Math.round(A.avgP))} PCS.`)}
    ${kpi('Days of inventory', `${fmt(Math.round(A.doi))}<small>hari</small>`, 'Saldo akhir PCS ÷ laju keluar harian 13 bulan. Tinggi karena stok dead stock besar.')}
    ${kpi('Utilisasi box', pct(A.used / A.total, 0), `${fmt(A.used)} dari ${fmt(A.total)} box terisi. ${fmt(A.dedBoxes)} box khusus Z1–Z2, rata-rata ${fmt(A.z3PerBox.toFixed(1))} SKU per box Z3.`, `<div class="meter"><i style="width:${A.used / A.total * 100}%"></i></div>`)}
    ${kpi('SKU aktif keluar', fmt(A.moving), `dari ${fmt(A.sku)} SKU (${pct(A.moving / A.sku)}). Z1 ${A.z1} · Z2 ${A.z2} · Z3 ${A.z3}.`)}
  </div>

  </details>${cldSection()}<div class="section-title">Operasional dari iPad <span>7 hari terakhir · ${getMode() === 'server' ? 'data bersama server' : 'data browser ini'}</span></div>
  <div class="kpis">
    ${kpi('Durasi tugas pengambilan', O.findAvg === null ? '—' : `${fmt(Math.round(O.findAvg))}<small>detik</small>`, O.findAvg === null ? 'Muncul setelah operator mencatat pengambilan di iPad.' : `Dari buka tugas sampai jumlah dicatat. Median ${fmt(Math.round(O.findMed))} dtk.`)}
    ${kpi('Pengambilan terverifikasi', O.verified === null ? '—' : pct(O.verified, 0), O.verified === null ? 'Persentase pengambilan yang memindai label box.' : `${O.picks} pengambilan; sisanya tanpa pindai label box.`)}
    ${kpi('Kecocokan catatan hitung', O.ira === null ? '—' : pct(O.ira, 0), O.ira === null ? 'Muncul setelah ada hitung fisik per box.' : `${O.counts} hitung fisik, toleransi ${s.settings.tolerance || 0}%.`)}
    ${kpi('Aktivitas', fmt(O.tx), `${O.picks} ambil · ${O.puts} masuk · ${O.moves} pindah box · ${O.adj} koreksi · ${O.ops} petugas.`)}
  </div>

  <div class="grid g-wide" style="margin-top:18px">
    <section class="panel"><header><h2>Kurva Pareto pengeluaran</h2><p>${fmt(A.pcsCount)} SKU PCS, hanya yang keluar ditampilkan. Garis putus: batas 80% (A) dan 95% (B).</p></header><div class="pad">${paretoChart()}</div></section>
    <section class="panel"><header><h2>Matriks ABC × FSN</h2><p>Dasar penetapan zona class-based storage.</p></header><div class="pad">${matrix()}</div></section>
  </div>
  <div class="grid g-wide" style="margin-top:18px">
    <section class="panel"><header><h2>Transaksi per hari</h2><p>14 hari terakhir dari aplikasi iPad.</p></header><div class="pad">${activityChart()}</div></section>
    <section class="panel"><header><h2>Jumlah SKU per zona</h2><p>ABC kuantitas per satuan + FSN(D) dari TOR tahunan, data 13 bulan.</p></header><div class="pad">${zoneBars(A)}
      <div class="legend" style="margin-top:16px">${floorLegend()}</div></div></section>
  </div>
  <div class="grid g2" style="margin-top:18px">
    <section class="panel"><header><h2>Denah per zona</h2><a class="btn small" href="#denah">Buka editor</a></header><div class="pad" style="max-width:380px;margin:auto">${floorSvg({ layout: s.layout, zones: bayZones(s.assign, v.byCode), compact: true })}</div></section>
    <section class="panel"><header><h2>Catatan perubahan</h2><p>Perubahan denah, box, dan slotting.</p></header><div class="pad"><ul class="log">${s.log.slice(0, 9).map(l => `<li>${esc(l.what)}<small>${when(l.at)} · ${esc(l.by)}</small></li>`).join('')}</ul></div></section>
  </div>
  <p class="hint" style="margin-top:20px">Jarak memakai satuan koordinat denah (rute siku pintu → lorong → bay, + penalti tingkat), bukan meter. KPI analisis berasal dari workbook ${esc(getData().meta.source)} (periode ${esc(getData().meta.period)}); KPI operasional dari transaksi Lokatika.</p>`;
}
const floorLegend = () => `<span><i style="background:var(--z1)"></i>Z1</span><span><i style="background:var(--z2)"></i>Z2</span><span><i style="background:var(--z3)"></i>Z3</span><span><i style="background:var(--z4)"></i>Z4 tinjauan</span><span><i style="background:var(--z0);box-shadow:inset 0 0 0 1px var(--line)"></i>kosong</span><span><i class="leak-sw"></i>rawan bocor</span><span><i style="background:var(--tag)"></i>pintu / terpilih</span>`;

// ====================== Denah & slotting ======================
function layoutPage() {
  const s = getState(), v = view(), seg = s.layout.segments.find(g => g.id === ui.seg) || s.layout.segments[0];
  ui.seg = seg.id;
  const missing = v.items.filter(i => needsSlot(i) && !v.slotOf[i.c]).length, T = travelKpi(v.items, s.layout, s.assign);
  const segSlots = (seg.to - seg.from + 1) * seg.levels * seg.boxes, segUsed = v.slots.filter(x => x.seg === seg.id && (s.assign[x.code] || []).length).length;
  return `<div class="toolbar">
    <label class="toggle ${ui.edit ? 'on' : ''}"><input type="checkbox" id="edit-toggle" ${ui.edit ? 'checked' : ''}> Geser rak & pintu</label>
    <button class="btn" data-act="add-seg">＋ Segmen rak</button>
    <span class="grow"></span>
    ${missing ? `<button class="btn" data-act="fill">Tempatkan ${missing} SKU tanpa box</button>` : ''}
    <button class="btn primary" data-act="reslot" data-arg="all">Terapkan layout usulan</button><button class="btn" data-act="reslot">Slotting ulang Z1–Z2</button>
  </div>
  <div class="statline" style="margin:-4px 0 16px"><span>Box total <b>${fmt(v.slots.length)}</b></span><span>Terisi <b>${fmt(Object.values(s.assign).filter(l => l.length).length)}</b></span><span>Estimasi jarak ambil <b>${fmt(Math.round(T.avg))}</b> (acak ${fmt(Math.round(T.random))}, <b>${pct(T.cut, 0)}</b> lebih dekat)</span><span>SKU tanpa box <b>${missing}</b></span></div>
  ${layoutCompare()}
  <div class="editor">
    <div class="floor-wrap panel"><div class="pad" style="padding-top:16px">${floorSvg({ layout: s.layout, zones: bayZones(s.assign, v.byCode), selected: seg.id, editable: ui.edit })}
      <div class="legend" style="margin-top:10px">${floorLegend()}</div>
      <p class="hint">${ui.edit ? 'Seret rak atau lingkaran pintu untuk menyesuaikan denah. Jarak & rute dihitung ulang otomatis.' : 'Klik rak untuk membuka box-nya. Aktifkan “Geser rak” untuk mengubah posisi.'}</p></div></div>
    <div class="grid" style="gap:18px">
      <section class="panel"><header><h2>Rak ${esc(seg.rack)} · segmen ${esc(seg.id)}</h2><p>${segUsed} dari ${segSlots} box terisi. Kode box: ${esc(seg.rack)}[bay]-[tingkat]-[box], mis. ${tag(`${seg.rack}${pad(seg.from)}-1-01`, 'sm')}</p></header>
        <form id="seg-form" class="pad"><div class="seg-form">
          <label class="field">Huruf rak<input name="rack" value="${esc(seg.rack)}" maxlength="1" required pattern="[A-Za-z]"></label>
          <label class="field">Bay dari<input name="from" type="number" min="1" max="99" value="${seg.from}" required></label>
          <label class="field">Bay sampai<input name="to" type="number" min="1" max="99" value="${seg.to}" required></label>
          <label class="field">Tingkat<input name="levels" type="number" min="1" max="9" value="${seg.levels}" required></label>
          <label class="field">Box per tingkat<input name="boxes" type="number" min="1" max="30" value="${seg.boxes}" required></label>
          <label class="field">Posisi X<input name="x" type="number" value="${Math.round(seg.x)}"></label>
          <label class="field">Posisi Y<input name="y" type="number" value="${Math.round(seg.y)}"></label>
          <label class="field">Panjang<input name="h" type="number" min="40" value="${Math.round(seg.h)}"></label>
          <label class="check-field"><input type="checkbox" name="leak" ${seg.leak ? 'checked' : ''}> Rawan bocor / atap / lembap</label>
        </div><p class="hint" style="margin:8px 0 0">Segmen rawan bocor dipakai paling akhir oleh slotting; barang di sana muncul di Rekomendasi untuk dipindah.</p><div class="form-foot"><button type="button" class="btn danger" data-act="del-seg">Hapus segmen</button><button class="btn primary">Simpan segmen</button></div></form></section>
      <section class="panel"><header><h2>Box di rak ini</h2><p>Seret box ke posisi lain untuk menukar isinya — kode lokator mengikuti posisi baru. Klik box untuk melihat & mengatur SKU.</p></header>
        <div class="pad">${elevation(seg, { assign: s.assign, byCode: v.byCode, stock: v.stock, draggable: true })}</div></section>
    </div>
  </div>`;
}

function svgPoint(svg, e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }

function bindLayout() {
  const svg = $('.editor svg.floor'); if (!svg) return;
  $('#edit-toggle').onchange = e => { ui.edit = e.target.checked; render(); };
  $$('.seg', svg).forEach(g => {
    let start = null, moved = false;
    g.addEventListener('pointerdown', e => {
      if (!ui.edit) return;
      const sg = getState().layout.segments.find(x => x.id === g.dataset.seg);
      start = { p: svgPoint(svg, e), x: sg.x, y: sg.y }; moved = false; g.setPointerCapture(e.pointerId); g.classList.add('dragging');
    });
    g.addEventListener('pointermove', e => { if (!start) return; const p = svgPoint(svg, e), dx = p.x - start.p.x, dy = p.y - start.p.y; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true; g.setAttribute('transform', `translate(${dx},${dy})`); });
    g.addEventListener('pointerup', async e => {
      if (!start) { ui.seg = g.dataset.seg; return render(); }
      const p = svgPoint(svg, e), dx = Math.round((p.x - start.p.x) / 2) * 2, dy = Math.round((p.y - start.p.y) / 2) * 2, id = g.dataset.seg; start = null;
      g.classList.remove('dragging');
      if (!moved) { ui.seg = id; return render(); }
      await mutate(s => { const sg = s.layout.segments.find(x => x.id === id); sg.x = Math.max(0, Math.min(PLAN.w - sg.w, sg.x + dx)); sg.y = Math.max(0, Math.min(PLAN.h - sg.h, sg.y + dy)); logEvent(s, adminName(), `Rak ${sg.rack} (segmen ${id}) digeser ${dx}, ${dy}`); });
      ui.seg = id; render();
    });
  });
  const dock = $('.dock', svg);
  if (ui.edit && dock) {
    let st = null;
    dock.addEventListener('pointerdown', e => { st = svgPoint(svg, e); dock.setPointerCapture(e.pointerId); e.stopPropagation(); });
    dock.addEventListener('pointermove', e => { if (!st) return; const p = svgPoint(svg, e); dock.setAttribute('transform', `translate(${p.x - st.x},${p.y - st.y})`); });
    dock.addEventListener('pointerup', async e => { if (!st) return; const p = svgPoint(svg, e), dx = p.x - st.x, dy = p.y - st.y; st = null;
      await mutate(s => { s.layout.dock.x = Math.round(s.layout.dock.x + dx); s.layout.dock.y = Math.round(s.layout.dock.y + dy); logEvent(s, adminName(), 'Titik pintu receiving dipindah — jarak box dihitung ulang'); }); render(); });
  }
  bindBoxDrag();
  $('#seg-form').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try {
      const lost = await mutate(s => {
        const sg = s.layout.segments.find(x => x.id === ui.seg);
        Object.assign(sg, { rack: f.rack.toUpperCase(), from: +f.from, to: +f.to, levels: +f.levels, boxes: +f.boxes, x: +f.x, y: +f.y, leak: f.leak === 'on' });
        if (sg.h >= sg.w) sg.h = Math.max(40, +f.h); else sg.w = Math.max(40, +f.h);
        validateLayout(s.layout);
        const valid = new Set(slotsOf(s.layout).map(x => x.code)); let lost = 0;
        for (const k of Object.keys(s.assign)) if (!valid.has(k)) { lost += s.assign[k].length; delete s.assign[k]; }
        logEvent(s, adminName(), `Segmen ${sg.id} diubah: rak ${sg.rack} bay ${sg.from}–${sg.to}, ${sg.levels} tingkat × ${sg.boxes} box${sg.leak ? ', ditandai rawan bocor' : ''}${lost ? `, ${lost} SKU kehilangan box` : ''}`);
        return lost;
      });
      toast(lost ? `Tersimpan. ${lost} SKU kehilangan box — klik “Tempatkan SKU tanpa box”.` : 'Segmen tersimpan.'); render();
    } catch (err) { toast(err.message, true); }
  };
}

function bindBoxDrag() {
  let src = null, ghost = null, over = null, sx = 0, sy = 0;
  $$('.elev.drag .box').forEach(b => {
    b.addEventListener('pointerdown', e => { src = b; sx = e.clientX; sy = e.clientY; b.setPointerCapture(e.pointerId); });
    b.addEventListener('pointermove', e => {
      if (src !== b) return;
      if (!ghost && Math.hypot(e.clientX - sx, e.clientY - sy) > 6) { ghost = b.cloneNode(true); ghost.classList.add('drag-ghost'); document.body.append(ghost); b.classList.add('lifted'); }
      if (!ghost) return;
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      const t = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches?.('.box[data-slot]') && x !== b);
      if (over !== t) { over?.classList.remove('drop'); over = t; over?.classList.add('drop'); }
    });
    b.addEventListener('pointerup', async () => {
      if (src !== b) return;
      const wasDrag = !!ghost, target = over; ghost?.remove(); ghost = null; over?.classList.remove('drop'); over = null; b.classList.remove('lifted'); src = null;
      if (!wasDrag) return boxDialog(b.dataset.slot);
      if (!target) return;
      const a = b.dataset.slot, c = target.dataset.slot;
      await mutate(s => { const x = s.assign[a] || [], y = s.assign[c] || []; if (y.length) s.assign[a] = y; else delete s.assign[a]; if (x.length) s.assign[c] = x; else delete s.assign[c]; logEvent(s, adminName(), `Isi box ${a} ⇄ ${c} ditukar`); });
      toast(`Box ${a} ⇄ ${c}. Pindahkan isi fisiknya & tempel ulang label bila perlu.`); render();
    });
    b.addEventListener('pointercancel', () => { ghost?.remove(); ghost = null; over?.classList.remove('drop'); b.classList.remove('lifted'); src = null; });
  });
}

function boxDialog(slot) {
  const v = view(), list = contents(slot), p = parseSlot(slot);
  const d = openDialog(`Box ${tag(slot, 'sm')}`, `<p style="margin-top:0" class="muted">Rak ${p.rack}, bay ${p.bay}, tingkat ${p.level}, box ${p.box}</p>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>SKU</th><th>Zona</th><th class="t-right">Stok</th><th></th></tr></thead><tbody>${list.map(it => `<tr><td><b>${esc(it.n)}</b><small>${esc(it.c)}</small></td><td>${zoneChip(it.z)}</td><td class="t-right num">${fmt(v.stock[it.c])} <small>${esc(it.u)}</small></td><td class="t-right"><button class="btn small" data-mv="${it.c}">Pindah</button> <button class="btn small danger" data-rm="${it.c}">Lepas</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state"><b>Box kosong</b></div>'}
    <form id="add-sku" class="scan-form" style="margin-top:16px"><input name="sku" placeholder="Tambah kode barang ke box ini" required inputmode="numeric"><button class="btn primary">Tambah</button></form>
    <p class="hint">Barang yang ditambahkan dilepas dari box lamanya. Setiap perubahan tercatat.</p>`, { wide: true });
  const reopen = () => { render(); boxDialog(slot); };
  $('#add-sku', d).onsubmit = async e => { e.preventDefault(); try { const c = new FormData(e.target).get('sku').trim(); if (!itemOf(c)) throw Error('Kode barang tidak ditemukan.'); await record({ type: 'relocate', sku: c, to: slot, by: adminName(), note: 'Diatur dari backoffice' }); toast('SKU ditempatkan.'); reopen(); } catch (err) { toast(err.message, true); } };
  $$('[data-rm]', d).forEach(b => b.onclick = async () => { await mutate(s => { s.assign[slot] = (s.assign[slot] || []).filter(c => c !== b.dataset.rm); if (!s.assign[slot].length) delete s.assign[slot]; logEvent(s, adminName(), `SKU ${b.dataset.rm} dilepas dari box ${slot}`); }); reopen(); });
  $$('[data-mv]', d).forEach(b => b.onclick = async () => { const to = prompt('Pindah ke kode box (mis. A03-2-04):'); if (!to) return; try { await record({ type: 'relocate', sku: b.dataset.mv, to: to.trim().toUpperCase(), slot, by: adminName(), note: 'Dipindah dari backoffice' }); reopen(); } catch (err) { toast(err.message, true); } });
}

function reslotDialog(mode = 'hot') {
  const s = getState(), v = view(), next = mode === 'hot' ? reslotHot(v.items, s.layout, s.assign) : mode === 'rak' ? slotByRack(v.items, s.layout) : autoSlot(v.items, s.layout);
  const cur = travelKpi(v.items, s.layout, s.assign), nw = travelKpi(v.items, s.layout, next.assign);
  const newIdx = skuIndex(next.assign), changed = v.items.filter(i => (v.slotOf[i.c] || '') !== (newIdx[i.c] || ''));
  const movedHot = changed.filter(i => dedicated(slotZone(i))).length;
  const d = openDialog('Slotting ulang berdasarkan ABC-FSN', `
    <div class="toolbar" role="radiogroup"><label class="toggle ${mode === 'hot' ? 'on' : ''}"><input type="radio" name="mode" value="hot" ${mode === 'hot' ? 'checked' : ''}> Hanya Z1–Z2 (disarankan)</label><label class="toggle ${mode === 'rak' ? 'on' : ''}"><input type="radio" name="mode" value="rak" ${mode === 'rak' ? 'checked' : ''}> Ikuti data rak A–H</label><label class="toggle ${mode === 'all' ? 'on' : ''}"><input type="radio" name="mode" value="all" ${mode === 'all' ? 'checked' : ''}> Semua zona dari nol</label></div>
    <p style="margin-top:0">${mode === 'rak' ? 'SKU di daftar yang ditempel di rak (lalu Pengelompokkan Rak & Aktual Mapping Excel) tetap di raknya: Z1–Z2 di box rak itu yang paling dekat pintu, lainnya di box terjauh rak itu urut nomor daftar. SKU lain mengikuti ABC-FSN pada box sisa.' : mode === 'hot' ? 'Z1 lalu Z2 (urut TOR tertinggi) ditata ulang ke box terdekat pintu, satu SKU per box. SKU Z3 tetap di box-nya kecuali box itu dibutuhkan Z1–Z2.' : `Semua SKU ditempatkan ulang: Z1–Z2 ke box terdekat, Z3 dikelompokkan per jenis & nama (${next.perBox} SKU per box). Banyak perpindahan fisik.`} Z0 tanpa pergerakan tidak diberi box.</p>
    <table class="diff-table"><thead><tr><th></th><th class="t-right">Sekarang</th><th class="t-right">Sesudah</th></tr></thead><tbody>
    <tr><td>Estimasi jarak ambil</td><td class="t-right num">${fmt(Math.round(cur.avg))}</td><td class="t-right num"><b>${fmt(Math.round(nw.avg))}</b></td></tr>
    <tr><td>Lebih dekat dari penyimpanan acak</td><td class="t-right">${pct(cur.cut, 0)}</td><td class="t-right"><b>${pct(nw.cut, 0)}</b></td></tr>
    <tr><td>SKU berpindah box</td><td></td><td class="t-right num"><b>${fmt(changed.length)}</b> <small>(${movedHot} di Z1–Z2)</small></td></tr></tbody></table>
    ${changed.length ? '<p class="hint">Perpindahan fisik perlu dikerjakan di gudang. Unduh daftar pindah sebelum menerapkan.</p>' : '<p class="hint">Penempatan sekarang sudah sesuai aturan.</p>'}
    <div class="form-foot"><button class="btn" data-dl ${changed.length ? '' : 'disabled'}>Unduh daftar pindah (CSV)</button><button class="btn" data-x>Batal</button><button class="btn primary" data-apply ${changed.length ? '' : 'disabled'}>Terapkan slotting</button></div>`, { wide: true });
  $$('[name=mode]', d).forEach(r => r.onchange = () => reslotDialog(r.value));
  $('[data-x]', d).onclick = closeDialog;
  $('[data-dl]', d).onclick = () => download(`daftar-pindah-${today()}.csv`, csv([['kode_barang', 'nama', 'zona', 'abc', 'fsn', 'box_lama', 'box_baru'], ...changed.map(i => [i.c, i.n, i.z, i.abc, i.fsn, v.slotOf[i.c] || '', newIdx[i.c] || ''])]), 'text/csv;charset=utf-8');
  $('[data-apply]', d).onclick = async () => { await mutate(s => { s.assign = next.assign; if (mode === 'rak') s.rakApplied = 'tempel-2026-10'; logEvent(s, adminName(), `Slotting ulang (${mode === 'hot' ? 'Z1–Z2' : mode === 'rak' ? 'ikuti data rak A–H' : 'semua zona'}) diterapkan — ${changed.length} SKU berpindah box`); }); closeDialog(); toast('Slotting baru diterapkan.'); render(); };
}

// ====================== SKU ======================
function skuRows() {
  const v = view(), q = ui.q.trim().toUpperCase();
  let list = v.items.filter(i => (!q || `${i.c} ${i.n} ${i.bc || ''} ${v.slotOf[i.c] || ''}`.toUpperCase().includes(q)) && (!ui.zone || i.z === ui.zone) && (!ui.abc || i.abc === ui.abc) && (!ui.fsn || i.fsn === ui.fsn) && (!ui.cat || i.cat === ui.cat));
  const S = { tor: (a, b) => (b.tor || 0) - (a.tor || 0), x: (a, b) => b.x - a.x, n: (a, b) => a.n.localeCompare(b.n), slot: (a, b) => (v.slotOf[a.c] || 'ZZ').localeCompare(v.slotOf[b.c] || 'ZZ'), k: (a, b) => v.stock[b.c] - v.stock[a.c] };
  return list.sort(S[ui.sort] || S.tor);
}
function skuPage() {
  const v = view(), list = skuRows(), pages = Math.max(1, Math.ceil(list.length / 50)); ui.page = Math.min(ui.page, pages);
  const sel = (name, opts, cur) => `<select class="input" data-f="${name}">${opts.map(([val, t]) => `<option value="${val}" ${val === cur ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const cats = [...new Set(v.items.map(i => i.cat))].sort();
  return `<div class="filters"><input class="input search" id="sku-q" type="search" placeholder="Cari kode, nama, barcode, atau box…" value="${esc(ui.q)}">
    ${sel('zone', [['', 'Semua zona'], ['Z1', 'Z1'], ['Z2', 'Z2'], ['Z3', 'Z3'], ['Z4', 'Z4'], ['Z0', 'Z0']], ui.zone)}
    ${sel('abc', [['', 'ABC'], ['A', 'A'], ['B', 'B'], ['C', 'C']], ui.abc)}${sel('fsn', [['', 'FSN'], ['F', 'F'], ['S', 'S'], ['N', 'N'], ['D', 'D']], ui.fsn)}
    ${sel('cat', [['', 'Semua jenis'], ...cats.map(c => [c, c])], ui.cat)}
    ${sel('sort', [['tor', 'Urut: TOR'], ['x', 'Urut: keluar'], ['k', 'Urut: stok'], ['slot', 'Urut: kode box'], ['n', 'Urut: nama']], ui.sort)}</div>
  <section class="panel"><div class="table-wrap"><table><thead><tr><th>Barang</th><th>Kelas</th><th>Zona</th><th class="t-right">Keluar 13 bln</th><th class="t-right">TOR/thn</th><th class="t-right">Stok sistem</th><th>Kode lokator</th></tr></thead><tbody>
  ${list.slice((ui.page - 1) * 50, ui.page * 50).map(i => `<tr class="click" data-sku="${i.c}"><td><b>${esc(i.n)}</b><small>${esc(i.c)} · ${esc(i.cat)}${i.bc ? ' · barcode ' + esc(i.bc) : ''}${i.active === false ? ' · <b>nonaktif</b>' : ''}</small></td><td>${classChip(i.abc, i.fsn)}</td><td>${zoneChip(i.z)}</td><td class="t-right num">${fmt(i.x)} <small>${esc(i.u)}</small></td><td class="t-right num">${i.tor === null ? '—' : fmt(i.tor)}</td><td class="t-right num">${fmt(v.stock[i.c])}</td><td>${tag(v.slotOf[i.c], 'sm')}</td></tr>`).join('') || '<tr><td colspan="7"><div class="empty-state"><b>Tidak ada SKU yang cocok</b>Ubah filter atau kata kunci.</div></td></tr>'}
  </tbody></table></div><div class="pager"><span>${fmt(list.length)} SKU · halaman ${ui.page} dari ${pages}</span><span><button class="btn small" data-act="pg" data-arg="-1" ${ui.page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button> <button class="btn small" data-act="pg" data-arg="1" ${ui.page >= pages ? 'disabled' : ''}>Berikutnya ›</button></span></div></section>`;
}

function skuDialog(code) {
  const v = view(), it = itemOf(code), slot = v.slotOf[code];
  const d = openDialog(esc(it.n), `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px">${tag(slot, 'lg')} ${zoneChip(it.z)} ${classChip(it.abc, it.fsn)} <span class="muted">${esc(it.c)} · ${esc(it.cat)}</span></div>
    <div class="grid g3" style="gap:10px;margin-bottom:16px">${[['Saldo 1 Sep 2025', it.o], ['Masuk 13 bln', it.i], ['Keluar 13 bln', it.x], ['Saldo 30 Sep 2026', it.k], ['Stok sistem kini', v.stock[code]], ['TOR / tahun', it.tor]].map(([l, x]) => `<div class="kpi" style="box-shadow:none;background:var(--surface-2);padding:12px 14px"><span class="k-label">${l}</span><span class="k-val" style="font-size:22px">${fmt(x)}</span></div>`).join('')}</div>
    <form id="sku-form"><div class="form-grid">
      <label class="field">Nama tampilan<input name="n" value="${esc(it.n)}" maxlength="90" required></label>
      <label class="field">Barcode pabrik (opsional)<input name="bc" value="${esc(it.bc || '')}" maxlength="60" placeholder="Pindai / ketik"></label>
      <label class="field">Kode box<input name="slot" value="${esc(slot || '')}" placeholder="A03-2-04" style="font-family:var(--mono)"></label>
      <label class="field">Status<select name="active"><option value="1">Aktif</option><option value="0" ${it.active === false ? 'selected' : ''}>Nonaktif</option></select></label>
    </div><p class="hint">${esc(ZONES[it.z].name)}: ${esc(ZONES[it.z].rule)}. Cakupan stok ${it.cov ? fmt(it.cov) + ' hari' : 'n.a.'}. ${it.rt ? `<b>Daftar di rak ${esc(it.rt)} no. ${it.ro}</b> (${esc(it.rs || '')}). ` : it.gr ? `Pengelompokkan Rak Excel: rak ${esc(it.gr)}. ` : ''}${it.ar ? `Mapping aktual sumber: rak ${esc(it.ar)}, urutan ${esc(it.ao)}, tingkat ${esc(it.al)}.` : ''} ${it.an ? esc(it.an) : ''}</p>
    <div class="form-foot"><button type="button" class="btn" data-close>Tutup</button><button class="btn primary">Simpan</button></div></form>`, { wide: true });
  $('.dlg-body [data-close]', d).onclick = closeDialog;
  $('#sku-form', d).onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try {
      const bc = f.bc.trim().toUpperCase();
      if (bc && (parseSlot(bc) || (view().barcodes.get(bc) && view().barcodes.get(bc) !== code) || (itemOf(bc) && bc !== code))) throw Error('Barcode sudah dipakai kode lain.');
      await mutate(s => { s.overrides[code] = { ...(s.overrides[code] || {}), n: f.n.trim(), bc: bc || undefined, active: f.active === '1' }; logEvent(s, adminName(), `Master ${code} diperbarui`); });
      const to = f.slot.trim().toUpperCase();
      if (to && to !== slot) await record({ type: 'relocate', sku: code, to, slot, by: adminName(), note: 'Diatur dari backoffice' });
      closeDialog(); toast('Tersimpan.'); render();
    } catch (err) { toast(err.message, true); }
  };
}

// ====================== Label ======================
function baseUrl() { const s = getState(); if (s.settings.baseUrl) return s.settings.baseUrl.replace(/\/$/, ''); if (info?.lan?.[0] && /localhost|127\.0\.0\.1/.test(location.hostname)) return `http://${info.lan[0]}:${location.port || 80}`; return location.origin; }
function labelRows(){const v=view(),s=getState();if(ui.lblKind==='sku')return skuLabels(v.items,v.slotOf,{q:ui.lblQ,rack:ui.lblRack,active:ui.lblActive});return v.slots.filter(x=>(ui.lblRack==='all'||x.rack===ui.lblRack)&&(!ui.lblOnly||(s.assign[x.code]||[]).length)).sort((a,b)=>a.code.localeCompare(b.code)).map(x=>({kind:'box',id:x.code,name:contents(x.code).length+' SKU di box usulan',slot:x.code,unit:'',zone:''}));}
function labelCard(row,base){const url=qrTarget(base,row);return `<article class="label sku-label"><div class="l-top"><span class="label-brand">LOKATIKA · ${row.kind==='sku'?'IDENTITAS SKU':'BOX USULAN'}</span><img src="assets/logo-gudang.svg" alt="Mustaka Rani"></div><div class="l-body">${qrSvg(url)}<div class="l-txt"><strong class="sku-label-code">${esc(row.id)}</strong><b>${esc(row.name)}</b>${row.kind==='sku'?`<span>Satuan: ${esc(row.unit)}</span>`:''}<small>${row.slot?'Lokator usulan: '+esc(row.slot):'Lokasi belum ditetapkan'}</small><small>Verifikasi penempatan fisik sebelum digunakan.</small></div></div></article>`;}
function labelPage(){const s=getState(),v=view(),list=labelRows(),batch=labelBatch(list,ui.lblPage,ui.lblSize),base=baseUrl();ui.lblPage=batch.page;const total=catalogStats(v.items,s.assign,v.slots).total;const racks=[...new Set(s.layout.segments.map(g=>g.rack))].sort();return `
 <div class="dashboard-intro no-print"><div>${ui.lblKind==='box'?'<span class="eyebrow">LOKASI / LABEL BOX</span><h2>Satu box, satu kode lokator.</h2><p>Label ditempel di bawah box. QR membuka lokasi dan isi box di iPad.</p>':`<span class="eyebrow">IDENTITAS BARANG / LABEL CETAK</span><h2>Satu SKU, satu identitas.</h2><p>${fmt(total)} SKU unik tersedia dalam master. Label barang terpisah dari label box.</p>`}</div></div>
 <div class="filters no-print"><select class="input" data-f="lblKind"><option value="sku" ${ui.lblKind==='sku'?'selected':''}>Label SKU / barang</option><option value="box" ${ui.lblKind==='box'?'selected':''}>Label box usulan</option></select><input id="label-q" class="input search" placeholder="${ui.lblKind==='box'?'Pencarian tersedia untuk label SKU':'Cari kode atau nama SKU…'}" value="${esc(ui.lblQ)}" ${ui.lblKind==='box'?'disabled':''}>
 <select class="input" data-f="lblRack"><option value="all">Semua rak / lokasi</option><option value="none" ${ui.lblRack==='none'?'selected':''}>Belum ada lokator</option>${racks.map(x=>`<option value="${x}" ${ui.lblRack===x?'selected':''}>Rak ${x} (usulan)</option>`).join('')}</select>
 ${ui.lblKind==='sku'?`<select class="input" data-f="lblActive"><option value="all">Seluruh status</option><option value="yes" ${ui.lblActive==='yes'?'selected':''}>Aktif</option><option value="no" ${ui.lblActive==='no'?'selected':''}>Nonaktif</option></select>`:`<label class="toggle"><input id="lbl-only" type="checkbox" ${ui.lblOnly?'checked':''}>Box terisi</label>`}</div>
 <div class="label-controls no-print"><span><b>${fmt(list.length)}</b> label sesuai filter · ${batch.start}–${batch.end}</span><label>Per batch <select data-f="lblSize">${[24,48,96,192].map(n=>`<option ${+ui.lblSize===n?'selected':''}>${n}</option>`).join('')}</select></label><label>Batch <input id="label-page" type="number" min="1" max="${batch.pages}" value="${batch.page}"> / ${batch.pages}</label><button class="btn small" data-act="label-prev" ${batch.page<=1?'disabled':''}>←</button><button class="btn small" data-act="label-next" ${batch.page>=batch.pages?'disabled':''}>→</button><span class="lc-actions"><button class="btn small" data-act="label-index">Indeks CSV</button><button class="btn small" data-act="label-all" ${!list.length?'disabled':''}>Semua label (HTML)</button><button class="btn primary" data-act="print" ${!list.length?'disabled':''}>Cetak batch (${batch.rows.length})</button></span></div>
 <p class="hint no-print">Semua hasil dapat diakses melalui nomor batch; tidak dipotong pada 240 label. QR SKU membuka barang, QR box membuka lokasi usulan. Alamat: ${esc(base)}. Cetak pada A4, skala 100%.</p>
 <div class="labels">${batch.rows.map(x=>labelCard(x,base)).join('')||'<p class="empty-state">Tidak ada label sesuai filter.</p>'}</div>`;}
async function exportAllLabels(){const rows=labelRows(),base=baseUrl();if(!rows.length)return;const btn=$('[data-act="label-all"]');if(btn)btn.disabled=true;try{const css=await(await fetch('css/labels-export.css')).text();const image=await(await fetch('assets/logo-gudang.svg')).blob();const logo=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(image);});let cards=[];for(let n=0;n<rows.length;n++){cards.push(labelCard(rows[n],base).replace('src="assets/logo-gudang.svg"',`src="${logo}"`));if(n%50===0){if(btn)btn.textContent=`Menyiapkan ${n+1}/${rows.length}…`;await new Promise(r=>setTimeout(r,0));}}const html=`<!doctype html><html lang="id"><meta charset="utf-8"><title>Label Lokatika (${rows.length})</title><style>${css}</style><div class="no-print"><h1>${rows.length} label Lokatika</h1><p>Dibuat ${esc(new Date().toLocaleString('id-ID'))}. QR mengikuti alamat ${esc(base)}. Lokator masih usulan. Cetak A4, skala 100%.</p><button onclick="window.print()">Cetak / Simpan PDF</button></div><main class="labels">${cards.join('')}</main></html>`;download(`Lokatika-${ui.lblKind}-${rows.length}-label.html`,html,'text/html;charset=utf-8');toast(`${rows.length} label berhasil diunduh.`);}finally{if(btn){btn.disabled=false;btn.textContent='Unduh semua label (HTML)';}}}

// ====================== Transaksi ======================
function txRows() { const q = ui.txQ.trim().toUpperCase(); return getState().tx.filter(t => (!ui.txType || t.type === ui.txType) && (!q || `${t.sku} ${itemOf(t.sku)?.n || ''} ${t.by} ${t.slot} ${t.to} ${t.ref}`.toUpperCase().includes(q))); }
function txPage() {
  const rows = txRows();
  return `<div class="filters"><input class="input search" id="tx-q" type="search" placeholder="Cari barang, petugas, box, dokumen…" value="${esc(ui.txQ)}">
    <select class="input" data-f="txType"><option value="">Semua kegiatan</option>${Object.entries(TX).map(([k, t]) => `<option value="${k}" ${ui.txType === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <button class="btn" data-act="tx-csv">Ekspor CSV</button><button class="btn" data-act="adjust">Koreksi stok</button></div>
  <section class="panel"><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Kegiatan</th><th>Barang</th><th class="t-right">Jumlah</th><th class="t-right">Δ stok</th><th>Box</th><th>Petugas</th><th>Catatan</th></tr></thead><tbody>
  ${rows.slice(0, 500).map(t => { const it = itemOf(t.sku); return `<tr><td>${when(t.at)}</td><td>${TX[t.type]}${t.type === 'out' ? (t.verified ? ' <span class="pill ok">dipindai</span>' : ' <span class="pill">manual</span>') : ''}${t.cond && t.cond !== 'ok' ? ` <span class="pill bad">${esc(CONDITIONS[t.cond] || t.cond)}</span>` : ''}${t.dur ? `<small>waktu temu ${Math.round(t.dur / 1000)} dtk</small>` : ''}</td><td>${esc(it?.n || t.sku)}<small>${esc(t.sku)}</small></td><td class="t-right num">${t.type === 'relocate' ? '—' : fmt(t.qty)} <small>${esc(t.unit)}</small></td><td class="t-right num">${t.d ? (t.d > 0 ? '+' : '') + fmt(t.d) : '—'}</td><td>${t.type === 'relocate' ? `${tag(t.slot, 'sm')} → ${tag(t.to, 'sm')}` : tag(t.slot, 'sm')}</td><td>${esc(t.by)}</td><td>${esc(t.ref || t.note || '')}${t.type === 'count' ? `<small>sistem ${fmt(t.sys)} · hitung ${fmt(t.counted)}</small>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="8"><div class="empty-state"><b>Belum ada transaksi</b>Transaksi dari iPad akan muncul di sini.</div></td></tr>'}
  </tbody></table></div><div class="pager"><span>${fmt(rows.length)} transaksi${rows.length > 500 ? ' · 500 terbaru ditampilkan, ekspor untuk semua' : ''}</span></div></section>`;
}
function adjustDialog() {
  const d = openDialog('Koreksi stok', `<form id="adj"><div class="form-grid"><label class="field">Kode barang<input name="sku" required inputmode="numeric"></label><label class="field">Arah<select name="dir"><option value="plus">Tambah</option><option value="minus">Kurangi</option></select></label><label class="field">Jumlah<input name="qty" type="number" step="any" min="0" required></label></div><label class="field" style="margin-top:14px">Alasan (wajib)<textarea name="note" required maxlength="200"></textarea></label><div class="form-foot"><button class="btn primary">Simpan koreksi</button></div></form>`);
  $('#adj', d).onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await record({ type: 'adjust', sku: f.sku.trim(), qty: +f.qty, dir: f.dir, note: f.note, by: adminName() }); closeDialog(); toast('Koreksi tercatat.'); render(); } catch (err) { toast(err.message, true); } };
}

// ====================== Akun petugas & admin ======================
// Mode server: disimpan server (data/admin.json). Mode statis: disusun di browser lalu diunduh sebagai admin-auth.json.
let acct = { loaded: false, list: [], draft: null, edit: null, err: '' };
async function loadAccounts(force) {
  if (acct.loaded && !force) return;
  if (session?.mode === 'server') { const r = await listUsers(); acct.list = r.ok ? r.users : []; acct.err = r.ok ? '' : r.error; }
  else acct.list = acct.draft || await staticAccounts();
  acct.loaded = true;
}
function accountsPanel() {
  if (!acct.loaded) { loadAccounts().then(() => { if (route === 'pengaturan') render(); }); return '<section class="panel" style="grid-column:1/-1"><header><h2>Akun petugas & admin</h2><p>Memuat akun…</p></header></section>'; }
  const server = session?.mode === 'server', L = acct.list, e = acct.edit ? L.find(u => u.user === acct.edit) : null;
  const nP = L.filter(u => u.role === 'petugas').length, nA = L.filter(u => u.role === 'admin').length;
  const rows = L.map(u => `<tr><td><b>${esc(u.nama)}</b><small>${esc(u.user)}${u.user === session?.user ? ' · akun Anda' : ''}</small></td>
    <td><span class="pill ${u.role === 'admin' ? 'warn' : 'ok'}">${esc(ROLES[u.role])}</span></td><td>${u.aktif ? 'Aktif' : '<span class="pill bad">Nonaktif</span>'}</td>
    <td class="t-right" style="white-space:nowrap"><button class="btn small" data-act="acc-edit" data-arg="${esc(u.user)}">Ubah / reset password</button>
    ${u.user === session?.user ? '' : `<button class="btn small" data-act="acc-toggle" data-arg="${esc(u.user)}">${u.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button> <button class="btn small danger" data-act="acc-del" data-arg="${esc(u.user)}">Hapus</button>`}</td></tr>`).join('');
  return `<section class="panel" style="grid-column:1/-1"><header><h2>Akun petugas & admin</h2><p>${nP} petugas · ${nA} admin. Petugas wajib masuk di iPad/HP untuk mencari lokasi dan mencatat ambil, simpan, hitung, dan pindah box; admin juga dapat membuka backoffice.</p></header><div class="pad">
    ${acct.err ? `<p class="hint" style="color:var(--bad)">${esc(acct.err)}</p>` : ''}
    <div class="table-wrap"><table><thead><tr><th>Nama</th><th>Peran</th><th>Status</th><th class="t-right">Aksi</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Belum ada akun.</td></tr>'}</tbody></table></div>
    <form id="acc-form" style="margin-top:18px"><h3 style="margin:0 0 10px;font-size:17px">${e ? `Ubah akun <code>${esc(e.user)}</code>` : 'Tambah akun'}</h3>
    <div class="form-grid"><label class="field">Nama pengguna<input name="user" required value="${esc(e?.user || '')}" ${e ? 'readonly' : ''} autocapitalize="none" spellcheck="false" placeholder="mis. rina.op" maxlength="32"></label>
    <label class="field">Nama lengkap (tercatat di transaksi)<input name="nama" maxlength="40" required value="${esc(e?.nama || '')}" placeholder="mis. Rina Wulandari"></label>
    <label class="field">Peran<select name="role"><option value="petugas" ${e?.role !== 'admin' ? 'selected' : ''}>Petugas gudang (iPad/HP)</option><option value="admin" ${e?.role === 'admin' ? 'selected' : ''}>Admin gudang (backoffice)</option></select></label>
    <label class="field">${e ? 'Password baru (kosongkan bila tetap)' : 'Password'}<input name="pass" type="password" autocomplete="new-password" ${e ? '' : 'required'}></label>
    <label class="field">Ulangi password<input name="pass2" type="password" autocomplete="new-password" ${e ? '' : 'required'}></label></div>
    <p class="hint">Nama pengguna 3–32 karakter (huruf kecil, angka, titik, minus). Password petugas minimal ${MIN_PASS.petugas} karakter, admin minimal ${MIN_PASS.admin}.</p>
    <div class="form-foot">${e ? '<button type="button" class="btn" data-act="acc-cancel">Batal</button>' : ''}<button class="btn primary">${e ? 'Simpan perubahan' : 'Buat akun'}</button></div></form>
    ${server ? '' : `<div class="notice" style="margin-top:16px"><b>Mode hosting statis.</b> Perubahan akun tidak dapat disimpan ke server. Setelah menambah atau mengubah akun, unduh <code>admin-auth.json</code>, ganti file lama di folder Lokatika, lalu unggah ulang folder ke Netlify. ${acct.draft ? '<b>Ada perubahan yang belum diunduh.</b>' : ''}
      <div class="toolbar" style="margin-top:10px"><button class="btn ${acct.draft ? 'primary' : ''}" data-act="acc-download">Unduh admin-auth.json (${L.length} akun)</button></div></div>`}
  </div></section>`;
}
async function accountSubmit(f) {
  const user = String(f.user || '').trim().toLowerCase(), role = f.role === 'admin' ? 'admin' : 'petugas', nama = String(f.nama || '').trim();
  const cur = acct.list.find(u => u.user === user), editing = !!acct.edit;
  if (!validUser(user)) throw Error('Nama pengguna 3–32 karakter: huruf kecil, angka, titik, minus, garis bawah.');
  if (!editing && cur) throw Error(`Nama pengguna "${user}" sudah dipakai.`);
  if (f.pass !== f.pass2) throw Error('Ulangi password belum sama.');
  if ((f.pass || !editing) && String(f.pass).length < MIN_PASS[role]) throw Error(`Password ${role} minimal ${MIN_PASS[role]} karakter.`);
  const admins = acct.list.filter(u => u.role === 'admin' && u.aktif && u.user !== user);
  if (cur?.role === 'admin' && role !== 'admin' && !admins.length) throw Error('Harus ada minimal satu admin aktif.');
  if (session?.mode === 'server') {
    const r = await saveUser({ user, nama, role, pass: f.pass || '', aktif: cur ? cur.aktif : true });
    if (!r.ok) throw Error(r.error);
  } else {
    const base = acct.draft || acct.list;
    const entry = f.pass ? await staticEntry(user, f.pass, role, nama, cur ? cur.aktif : true) : { ...cur, nama, role };
    acct.draft = [...base.filter(u => u.user !== user), entry];
  }
  acct.edit = null; await loadAccounts(true);
  toast(editing ? 'Akun diperbarui.' : `Akun ${user} dibuat.`);
}
async function accountAction(a, user) {
  const u = acct.list.find(x => x.user === user);
  if (a === 'acc-edit') { acct.edit = user; render(); $('#acc-form [name=nama]')?.focus(); return; }
  if (a === 'acc-cancel') { acct.edit = null; return render(); }
  if (a === 'acc-download') { download('admin-auth.json', staticFile(acct.draft || acct.list), 'application/json'); acct.draft = null; acct.loaded = false; toast('admin-auth.json diunduh. Unggah ulang ke Netlify agar berlaku.'); return render(); }
  if (!u) return;
  const lastAdmin = u.role === 'admin' && !acct.list.some(x => x.role === 'admin' && x.aktif && x.user !== user);
  if ((a === 'acc-del' || (a === 'acc-toggle' && u.aktif)) && lastAdmin) throw Error('Harus ada minimal satu admin aktif.');
  if (a === 'acc-del' && !confirm(`Hapus akun ${u.nama} (${u.user})? Riwayat transaksinya tetap tersimpan.`)) return;
  if (session?.mode === 'server') {
    const r = a === 'acc-del' ? await removeUser(user) : await saveUser({ user, nama: u.nama, role: u.role, aktif: !u.aktif });
    if (!r.ok) throw Error(r.error);
  } else {
    const base = acct.draft || acct.list;
    acct.draft = a === 'acc-del' ? base.filter(x => x.user !== user) : base.map(x => x.user === user ? { ...x, aktif: !x.aktif } : x);
  }
  await loadAccounts(true); toast(a === 'acc-del' ? 'Akun dihapus.' : u.aktif ? 'Akun dinonaktifkan.' : 'Akun diaktifkan.'); render();
}

// ====================== Pengaturan ======================
function settingsPage() {
  const s = getState(), m = getData().meta;
  return `<div class="grid g2">
  ${accountsPanel()}
  <section class="panel"><header><h2>Aturan stok & label</h2></header><form id="set-form" class="pad">
    <div class="form-grid"><label class="field">Toleransi selisih hitung (%)<input name="tolerance" type="number" min="0" max="10" step="0.1" value="${s.settings.tolerance || 0}"></label>
    <label class="field">Perlu pesan bila stok cukup &lt; (hari)<input name="reorderDays" type="number" min="1" max="365" value="${s.settings.reorderDays || ORDER_DEFAULT.reorderDays}"></label>
    <label class="field">Jangan pesan bila stok cukup &gt; (hari)<input name="overDays" type="number" min="30" max="3650" value="${s.settings.overDays || ORDER_DEFAULT.overDays}"></label></div>
    <label class="field" style="margin-top:14px">Alamat Lokatika untuk QR label<input name="baseUrl" type="url" value="${esc(s.settings.baseUrl || '')}" placeholder="${esc(baseUrl())}"></label>
    <p class="hint">Kosongkan untuk otomatis memakai alamat Wi-Fi komputer ini. Contoh: http://192.168.1.10:5173</p>
    <div class="form-foot"><button class="btn primary">Simpan pengaturan</button></div></form></section>
  <section class="panel"><header><h2>Akun & sesi</h2><p>${session ? `Masuk sebagai <b>${esc(session.user)}</b> · sesi berakhir ${new Date(session.exp).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Tidak ada sesi.'}</p></header><div class="pad">
    ${session?.mode === 'server' ? `<form id="pw-form"><div class="form-grid"><label class="field">Password lama<input name="old" type="password" autocomplete="current-password" required></label>
    <label class="field">Password baru (min. 8 karakter)<input name="new" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="field">Ulangi password baru<input name="new2" type="password" autocomplete="new-password" minlength="8" required></label></div>
    <div class="form-foot"><button class="btn primary">Ganti password</button></div></form>
    <p class="hint">Akun petugas dan admin lain dikelola pada panel Akun petugas &amp; admin.</p>`
    : `<p class="hint" style="margin-top:0">Mode hosting statis: password dicocokkan di browser terhadap <code>admin-auth.json</code>. Untuk mengganti password sendiri, ubah akun Anda di panel Akun petugas &amp; admin, unduh <code>admin-auth.json</code>, lalu unggah ulang ke Netlify. Login ini hanya penghalang akses biasa; versi publik harus tetap memakai data anonim.</p>`}
    <div class="toolbar" style="margin-top:12px"><button class="btn" data-act="logout">Keluar dari backoffice</button></div>
  </div></section>
  <section class="panel"><header><h2>Asisten AI (Tanya Lokatika)</h2><p>${info?.ai?.enabled ? `Aktif dengan Claude (${esc(info.ai.model)}). Pertanyaan bebas dijawab AI dengan konteks data gudang; perintah biasa tetap dijawab lokal.` : 'Mode lokal: asisten memahami perintah sehari-hari tanpa internet (cari, ambil, simpan, box kosong, tugas hari ini, cara pakai).'}</p></header><div class="pad">
    ${info?.mode === 'netlify' ? '<p class="hint" style="margin-top:0">Di hosting Netlify, asisten berjalan dalam mode lokal (tanpa AI Claude). Perintah sehari-hari seperti cari, ambil, box kosong, dan tugas hari ini tetap bisa dipakai.</p>' : ''}<p class="hint" style="margin-top:0;${info?.mode === 'netlify' ? 'display:none' : ''}">Untuk mengaktifkan AI Claude, jalankan server dengan API key Anthropic:<br><code>Windows PowerShell: $env:ANTHROPIC_API_KEY="sk-ant-..."; npm run dev</code><br><code>macOS/Linux: ANTHROPIC_API_KEY=sk-ant-... npm run dev</code><br>Opsional: <code>LOKATIKA_AI_MODEL</code> untuk mengganti model. Butuh internet di komputer server; data yang dikirim hanya nama/kode/box/stok barang terkait pertanyaan.</p></div></section>
  <section class="panel"><header><h2>Data</h2><p>${getMode() === 'server' ? (info?.mode === 'netlify' ? 'Mode server Netlify: data tersimpan di server (Netlify Blobs) dan dipakai bersama Backoffice, iPad, dan HP secara langsung.' : 'Mode server: Backoffice, iPad, dan HP memakai data yang sama di komputer server.') : 'Mode lokal: data hanya ada di browser ini. Server sinkron tidak aktif — deploy lewat GitHub/Netlify CLI agar iPad dan HP ikut tersinkron.'}</p></header><div class="pad">
    <div class="statline" style="margin:0 0 14px"><span>Sumber <b>${esc(m.source)}</b></span><span>Periode <b>${esc(m.period)}</b></span><span>SKU <b>${fmt(m.skuCount)}</b></span><span>Saldo tidak cocok <b>${m.reconErrors}</b></span><span>Revisi data <b>${s.rev}</b></span></div>
    <div class="toolbar"><button class="btn" data-act="export-lokator">Unduh kode lokator (CSV)</button><button class="btn" data-act="backup">Backup JSON</button><label class="btn">Pulihkan backup<input type="file" id="restore" accept="application/json" hidden></label></div>
    <div class="toolbar"><button class="btn danger" data-act="reset">Mulai ulang dari data 13 bulan</button></div>
    <p class="hint">“Mulai ulang” menghapus transaksi & perubahan denah, lalu membuat slotting awal lagi. Unduh backup dahulu.</p>
    ${info?.mode === 'netlify' ? `<h3 style="font-size:15px;margin:18px 0 6px">Buka di HP dan iPad</h3><p class="hint" style="margin-top:0">HP: <b>${esc(location.origin)}/hp.html</b> · iPad: <b>${esc(location.origin)}/</b>. Masuk dengan akun petugas; data langsung sama dengan backoffice. Di iPad: Safari → Bagikan → Tambahkan ke Layar Utama.</p><div class="hp-qr">${qrSvg(location.origin + '/hp.html', 3)}</div>` : `<h3 style="font-size:15px;margin:18px 0 6px">Scan dari HP</h3><p class="hint" style="margin-top:0">${info?.httpsPort && info?.lan?.length ? `Buka <b>https://${info.lan[0]}:${info.httpsPort}/hp.html</b> di HP (Wi-Fi sama), terima peringatan sertifikat sekali, lalu izinkan kamera.</p><div class="hp-qr">${qrSvg(`https://${info.lan[0]}:${info.httpsPort}/hp.html`, 3)}</div>` : 'Jalankan lewat npm run dev; alamat HTTPS untuk kamera HP muncul di sini dan di terminal. Tanpa HTTPS, halaman <b>hp.html</b> tetap bisa memotret kode.</p>'}
    <h3 style="font-size:15px;margin:18px 0 6px">Buka di iPad</h3><p class="hint" style="margin-top:0">${info?.lan?.length ? info.lan.map(ip => `<b>http://${ip}:${location.port || 80}</b>`).join(' atau ') + ' — sambungkan iPad ke Wi-Fi yang sama, buka di Safari, lalu Bagikan → Tambahkan ke Layar Utama.' : 'Alamat Wi-Fi muncul saat dijalankan dengan npm run dev.'}</p>`}
  </div></section></div>`;
}

// ====================== Rekomendasi ======================
const POLICIES = [
  ['Class-based storage', 'Zona dari ABC-FSN 13 bulan: Z1 (A atau fast) paling dekat pintu, Z2 (B atau slow) setelahnya, Z3 lambat di tengah, Z4 dead stock di box terjauh/atas.'],
  ['Golden zone', 'Barang Z1 di tingkat 1–2 (setinggi pinggang–dada) agar ambil cepat dan aman; tingkat atas untuk Z3.'],
  ['Satu SKU satu box (Z1–Z2)', 'Barang cepat tidak dicampur agar tidak salah ambil; Z3 boleh ±4 SKU per box, dikelompokkan per keluarga produk.'],
  ['FIFO per versi desain', 'Etiket versi lama dipakai lebih dulu; tulis tanggal terima di box. Versi desain usang dipisah dan ditinjau dengan PPIC.'],
  ['Hitung siklus ABC', `Kelas A tiap ${CYCLE_DAYS.A} hari, B tiap ${CYCLE_DAYS.B} hari, C tiap ${CYCLE_DAYS.C} hari — lebih ringan dari stock opname total, akurasi tetap terjaga.`],
  ['5S & label', 'Setiap box berlabel QR kuning menghadap lorong; lorong bebas barang; Rak H dan label ambigu dikonfirmasi sebelum dipakai.'],
];
function recPage() {
  const s = getState(), v = view(), a = actions(s, v), lastCount = {};
  for (const t of s.tx) if (t.type === 'count' && !lastCount[t.sku]) lastCount[t.sku] = t.at;
  const sec = (title, sub, n, body, act = '') => `<section class="panel rec-sec"><header><h2>${title} <span class="pill ${n ? 'warn' : 'ok'}">${n ? fmt(n) : 'beres'}</span></h2>${act}<p>${sub}</p></header><div class="pad">${body}</div></section>`;
  const table = (head, rows) => rows.length ? `<div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '<p class="hint">Tidak ada yang perlu dikerjakan.</p>';
  return `<div class="dashboard-intro"><div><h2>Rekomendasi penyimpanan</h2><p>Saran otomatis dari aturan Teknik Industri di bawah. Semua saran perlu dicek fisik sebelum dikerjakan.</p></div><button class="btn" data-act="rec-csv">Unduh semua saran (CSV)</button></div>
  <div class="policy-grid">${POLICIES.map(([t, d]) => `<div class="policy"><b>${t}</b><p>${d}</p></div>`).join('')}</div>
  ${rackSection(s, v)}
  <div class="grid" style="margin-top:18px">
  ${sec('Dekatkan barang cepat ke pintu', 'SKU Z1–Z2 yang box idealnya ≥15% lebih dekat dari box sekarang.', a.relocate.length, table(['Barang', 'Zona', 'Box sekarang', 'Box saran', 'Lebih dekat'], a.relocate.slice(0, 20).map(r => `<tr class="click" data-sku="${r.it.c}"><td><b>${esc(r.it.n)}</b><small>${esc(r.it.c)} · TOR ${fmt(r.it.tor)}</small></td><td>${zoneChip(r.it.z)}</td><td>${tag(r.from, 'sm')}</td><td>${tag(r.to, 'sm')}</td><td class="num">${pct(r.gain, 0)}</td></tr>`)), a.relocate.length ? '<button class="btn small primary" data-act="reslot">Tinjau & terapkan</button>' : '')}
  ${sec('Jadwal hitung siklus (ABC)', `Box berisi barang aktif yang belum dihitung dalam ${CYCLE_DAYS.A}/${CYCLE_DAYS.B}/${CYCLE_DAYS.C} hari (A/B/C). Urut kelas lalu jarak.`, a.countDue.length, table(['Box', 'Kelas', 'SKU', 'Terakhir dihitung'], a.countDue.slice(0, 20).map(r => `<tr><td>${tag(r.slot, 'sm')}</td><td>${r.cls}</td><td>${r.list.map(x => esc(x.it.n)).slice(0, 2).join('<br>')}${r.list.length > 2 ? `<small>+${r.list.length - 2} lainnya</small>` : ''}</td><td>${r.list[0].last ? when(new Date(r.list[0].last).toISOString()) : 'Belum pernah'}</td></tr>`)) + (a.countDue.length > 20 ? `<p class="hint">${fmt(a.countDue.length - 20)} box lainnya ada di CSV.</p>` : ''))}
  ${sec('Stok menipis', 'Cakupan = stok sistem ÷ laju keluar harian 13 bulan. Di bawah 7 hari → laporkan ke PPIC/pembelian.', a.lowStock.length, table(['Barang', 'Stok sistem', 'Keluar 13 bln', 'Cakupan'], a.lowStock.slice(0, 20).map(r => `<tr class="click" data-sku="${r.it.c}"><td><b>${esc(r.it.n)}</b><small>${esc(r.it.c)}</small></td><td class="num">${fmt(r.stock)} ${esc(r.it.u)}</td><td class="num">${fmt(r.it.x)}</td><td>${r.stock <= 0 ? '<span class="pill bad">Habis</span>' : `${fmt(Math.round(r.cover))} hari`}</td></tr>`)))}
  ${sec('Barang belum punya box', 'Barang yang perlu box tetapi belum ditempatkan.', a.unslotted.length, table(['Barang', 'Zona'], a.unslotted.slice(0, 20).map(i => `<tr class="click" data-sku="${i.c}"><td><b>${esc(i.n)}</b><small>${esc(i.c)}</small></td><td>${zoneChip(i.z)}</td></tr>`)), a.unslotted.length ? '<button class="btn small primary" data-act="fill">Tempatkan otomatis</button>' : '')}
  ${sec('Box cadangan terlalu padat', `Box berisi lebih dari ${a.perBox + 1} SKU — rawan salah ambil.`, a.crowded.length, table(['Box', 'Jumlah SKU'], a.crowded.map(r => `<tr><td>${tag(r.slot, 'sm')}</td><td class="num">${r.n}</td></tr>`)))}
  ${sec('Kondisi barang (hitung terakhir)', 'Barang yang dilaporkan berdebu, basah, atau rusak saat hitung fisik (loop R3). Bersihkan, pindah ke box kering, atau laporkan ke QC.', a.damaged.length, table(['Barang', 'Kondisi', 'Box', 'Dilaporkan'], a.damaged.slice(0, 20).map(r => `<tr class="click" data-sku="${r.it.c}"><td><b>${esc(r.it.n)}</b><small>${esc(r.it.c)}</small></td><td><span class="pill ${r.t.cond === 'rusak' || r.t.cond === 'basah' ? 'bad' : 'warn'}">${esc(CONDITIONS[r.t.cond] || r.t.cond)}</span></td><td>${tag(r.slot, 'sm')}</td><td>${when(r.t.at)} · ${esc(r.t.by)}</td></tr>`)))}
  ${sec('Barang di segmen rawan bocor', 'Segmen ditandai rawan bocor di Denah. Pindahkan isinya ke box kering, terutama kertas/etiket.', a.wet.length, table(['Barang', 'Zona', 'Box'], a.wet.slice(0, 20).map(r => `<tr class="click" data-sku="${r.it.c}"><td><b>${esc(r.it.n)}</b><small>${esc(r.it.c)}</small></td><td>${zoneChip(r.it.z)}</td><td>${tag(r.slot, 'sm')}</td></tr>`)), a.wet.length ? '<button class="btn small primary" data-act="reslot" data-arg="all">Tinjau layout usulan</button>' : '')}
  ${sec('Tinjau dead stock terbesar', 'Tidak keluar sama sekali selama 13 bulan tetapi stoknya besar. Bahas dengan PPIC: masih dipakai, ganti desain, atau dikurangi. Bukan perintah buang.', a.review.length, table(['Barang', 'Stok', 'Kelas'], a.review.map(i => `<tr class="click" data-sku="${i.c}"><td><b>${esc(i.n)}</b><small>${esc(i.c)}</small></td><td class="num">${fmt(v.stock[i.c])} ${esc(i.u)}</td><td>${classChip(i.abc, i.fsn)}</td></tr>`)))}
  </div>`;
}

// Data rak tempel (foto daftar di rak A–H) vs master & slotting
const RAK_KIND = { bocor: ['bad', 'Rawan bocor'], dekatkan: ['warn', 'Dekatkan'], jauhkan: ['warn', 'Geser ke ujung'], belum: ['bad', 'Belum ada box'], tetap: ['ok', 'Sesuai'] };
function rackRows(s, v) {
  return rackAdvice(v.items, s.layout, s.assign).sort((a, b) => a.home.rack.localeCompare(b.home.rack) || a.home.order - b.home.order);
}
function rackSection(s, v) {
  const rows = rackRows(s, v), meta = getData().meta.rakTempel, racks = [...new Set(rows.map(r => r.home.rack))].sort();
  const todo = rows.filter(r => r.kind !== 'tetap');
  const inHome = rows.filter(r => r.cur && r.cur[0] === r.home.rack).length;
  const sum = racks.map(k => { const l = rows.filter(r => r.home.rack === k); return `<div class="policy"><b>Rak ${k}</b><p>${fmt(l.filter(r => r.home.src === 'tempel').length)} dari daftar tempel · ${fmt(l.length)} SKU ber-rak · ${fmt(l.filter(r => dedicated(r.zone)).length)} Z1–Z2 · ${fmt(l.filter(r => r.kind !== 'tetap').length)} saran</p></div>`; }).join('');
  const banner = s.rakApplied ? '' : `<div class="rak-banner"><b>Data rak A–H belum diterapkan ke box.</b> Slotting sekarang masih ABC-FSN murni. <button class="btn small primary" data-act="reslot" data-arg="rak">Tinjau "Ikuti data rak"</button></div>`;
  return `<section class="panel rec-sec" style="margin-top:18px"><header><h2>Sesuaikan dengan daftar rak A–H <span class="pill ${todo.length ? 'warn' : 'ok'}">${todo.length ? fmt(todo.length) + ' saran' : 'sesuai'}</span></h2>
    <button class="btn small" data-act="rak-csv">Unduh daftar rak + saran (CSV)</button><button class="btn small" data-act="reslot" data-arg="rak">Ikuti data rak</button>
    <p>${meta ? `${fmt(meta.baris)} baris dari foto daftar di rak, ${fmt(meta.cocok)} SKU cocok dengan master. ` : ''}${fmt(inHome)} dari ${fmt(rows.length)} SKU ber-rak sudah di raknya. Rak rumah = daftar tempel → Pengelompokkan Rak → Aktual Mapping (Excel).</p></header>
    <div class="pad">${banner}<div class="policy-grid">${sum}</div>
    ${todo.length ? `<div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Rak · no</th><th>Barang</th><th>Zona</th><th>Box sekarang</th><th>Saran</th></tr></thead><tbody>${todo.slice(0, 30).map(r => `<tr class="click" data-sku="${r.it.c}"><td>${r.home.rack}${r.home.src === 'tempel' ? ' · ' + r.home.order : ' <small>(' + r.home.src + ')</small>'}</td><td><b>${esc(r.it.n)}</b><small>${esc(r.it.c)} · ${classChip(r.it.abc, r.it.fsn)}</small></td><td>${zoneChip(r.zone)}</td><td>${tag(r.cur, 'sm')}</td><td><span class="pill ${RAK_KIND[r.kind][0]}">${RAK_KIND[r.kind][1]}</span> ${esc(r.rec)}${r.to ? ' ' + tag(r.to, 'sm') : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </div></section>`;
}
function exportRak() {
  const s = getState(), v = view(), rows = rackRows(s, v);
  download(`Rekomendasi_Penempatan_Rak_A-H-${today()}.csv`, csv([['rak', 'no_daftar', 'sumber_rak', 'kode_barang', 'nama', 'status_cocok', 'abc', 'fsn', 'zona', 'tor_sep', 'keluar_sep', 'stok_sistem', 'kode_lokator', 'saran', 'box_saran'],
    ...rows.map(r => [r.home.rack, r.home.src === 'tempel' ? r.home.order : '', r.home.src, r.it.c, r.it.n, r.it.rs || '', r.it.abc, r.it.fsn, r.zone, r.it.tor ?? '', r.it.x, v.stock[r.it.c], r.cur || '', r.rec, r.to || ''])]), 'text/csv;charset=utf-8');
}
function exportRecs() {
  const s = getState(), v = view(), a = actions(s, v), rows = [['jenis', 'kode_barang', 'nama', 'box', 'box_saran', 'keterangan']];
  a.relocate.forEach(r => rows.push(['dekatkan', r.it.c, r.it.n, r.from, r.to, `lebih dekat ${Math.round(r.gain * 100)}%`]));
  a.countDue.forEach(r => r.list.forEach(x => rows.push(['hitung', x.it.c, x.it.n, r.slot, '', `kelas ${x.it.abc}`])));
  a.lowStock.forEach(r => rows.push(['stok_menipis', r.it.c, r.it.n, v.slotOf[r.it.c] || '', '', `stok ${r.stock}, cakupan ${r.cover.toFixed(1)} hari`]));
  a.unslotted.forEach(i => rows.push(['tanpa_box', i.c, i.n, '', '', i.z]));
  a.damaged.forEach(r => rows.push(['kondisi_barang', r.it.c, r.it.n, r.slot || '', '', CONDITIONS[r.t.cond] || r.t.cond]));
  a.wet.forEach(r => rows.push(['rawan_bocor', r.it.c, r.it.n, r.slot, '', 'pindah ke box kering']));
  a.review.forEach(i => rows.push(['tinjau_dead_stock', i.c, i.n, v.slotOf[i.c] || '', '', `stok ${v.stock[i.c]}`]));
  download(`rekomendasi-lokatika-${today()}.csv`, csv(rows), 'text/csv;charset=utf-8');
}


// ====================== Layout usulan vs eksisting ======================
// Eksisting: SKU di rak rumahnya (daftar tempel / Pengelompokkan / Aktual) di posisi acak dalam rak; tanpa rak → acak.
function compareStats() {
  const s = getState(), v = view(), slots = v.slots, mov = v.items.filter(i => i.x > 0);
  const all = slots.reduce((t, x) => t + x.dist, 0) / slots.length, rk = {};
  for (const x of slots) (rk[x.rack] ||= []).push(x.dist);
  for (const k in rk) rk[k] = rk[k].reduce((a, b) => a + b, 0) / rk[k].length;
  const dist = Object.fromEntries(slots.map(x => [x.code, x.dist]));
  const w = mov.reduce((t, i) => t + (i.sh || 0), 0) || 1;
  const m = f => ({ per: mov.reduce((t, i) => t + f(i), 0) / mov.length, vol: mov.reduce((t, i) => t + (i.sh || 0) * f(i), 0) / w });
  const usul = autoSlot(v.items, s.layout).assign, iu = skuIndex(usul);
  return {
    acak: m(() => all),
    eks: m(i => { const h = homeOf(i); return h && rk[h.rack] ? rk[h.rack] : all; }),
    usulan: m(i => dist[iu[i.c]] ?? all),
    kini: m(i => dist[v.slotOf[i.c]] ?? all),
    known: mov.filter(i => homeOf(i)).length, n: mov.length,
  };
}
function layoutCompare() {
  const c = compareStats(), r = x => fmt(Math.round(x)), cut = (a, b) => pct(1 - a / b, 0);
  const row = (t, x, note = '') => `<tr><td>${t}${note ? `<small>${note}</small>` : ''}</td><td class="t-right num">${r(x.per)}</td><td class="t-right num">${r(x.vol)}</td></tr>`;
  return `<section class="panel compare-panel"><header><h2>Layout usulan vs eksisting</h2><p>Jarak pintu → box rata-rata untuk ${fmt(c.n)} SKU yang keluar dalam 13 bulan. “Tertimbang” = dibobot porsi pengeluaran (barang yang sering/banyak keluar lebih berpengaruh).</p></header>
  <div class="pad"><div class="table-wrap"><table><thead><tr><th>Skenario</th><th class="t-right">Per SKU</th><th class="t-right">Tertimbang</th></tr></thead><tbody>
  ${row('Acak', c.acak, 'Tanpa aturan penempatan')}
  ${row('Eksisting', c.eks, `Rak dari daftar/Excel; hanya ${fmt(c.known)} dari ${fmt(c.n)} SKU aktif punya rak tercatat`)}
  ${row('Usulan class-based', c.usulan, `Lebih dekat ${cut(c.usulan.vol, c.eks.vol)} (tertimbang) dibanding eksisting`)}
  ${row('Penempatan di sistem sekarang', c.kini)}
  </tbody></table></div><p class="hint">Satuan koordinat denah, bukan meter. Ukur skala denah (mis. panjang satu bay) untuk konversi ke meter.</p></div></section>`;
}

// ====================== Cek sebelum pesan (R1) ======================
const VERDICT = { jangan: 'bad', pesan: 'warn', pantau: 'ok', tinjau: '' };
function orderPage() {
  const s = getState(), v = view(), set = s.settings, L = orderLists(v, set), q = ui.oq.trim();
  const hits = q ? search(q, 12) : [];
  const card = it => { const r = orderCheck(it, v.stock[it.c], set); return `<div class="order-card ${r.verdict}"><div><b>${esc(it.n)}</b><small>${esc(it.c)} · ${classChip(it.abc, it.fsn)} ${zoneChip(it.z)} · box ${tag(v.slotOf[it.c], 'sm')}</small></div>
    <div class="order-facts"><span><b>${fmt(v.stock[it.c])}</b> ${esc(it.u)} stok</span><span><b>${it.xd ? fmt(Math.round(it.xd * 30)) : '0'}</b> keluar/bulan</span><span><b>${r.cover === null ? '—' : fmt(Math.round(r.cover))}</b> hari cukup</span></div>
    <div class="order-verdict"><span class="pill ${VERDICT[r.verdict]}">${r.label}</span><p>${esc(r.why)}</p></div></div>`; };
  const tbl = (rows, extra) => `<div class="table-wrap"><table><thead><tr><th>Barang</th><th>Kelas</th><th class="t-right">Stok</th><th class="t-right">Keluar/bulan</th><th class="t-right">Cukup (hari)</th></tr></thead><tbody>${rows.slice(0, 25).map(r => `<tr class="click" data-sku="${r.it.c}"><td><b>${esc(r.it.n)}</b><small>${esc(r.it.c)}</small></td><td>${classChip(r.it.abc, r.it.fsn)}</td><td class="t-right num">${fmt(r.stock)} <small>${esc(r.it.u)}</small></td><td class="t-right num">${fmt(Math.round((r.it.xd || 0) * 30))}</td><td class="t-right num">${r.cover === null ? 'tidak keluar' : fmt(Math.round(r.cover))}</td></tr>`).join('')}</tbody></table></div>${rows.length > 25 ? `<p class="hint">${fmt(rows.length - 25)} SKU lainnya ada di CSV.</p>` : ''}`;
  return `<div class="dashboard-intro"><div><h2>Cek sebelum pesan</h2><p>Memutus loop R1 (stok tidak terlihat → pesan cadangan berlebih → gudang padat). Stok cukup = stok sistem ÷ rata-rata keluar harian 13 bulan.</p></div><button class="btn" data-act="order-csv">Unduh daftar (CSV)</button></div>
  <section class="panel"><div class="pad"><input class="input search" id="order-q" type="search" placeholder="Ketik kode atau nama barang yang mau dipesan…" value="${esc(q)}" style="width:100%">
    <p class="hint">Aturan: perlu pesan bila stok cukup &lt; ${set.reorderDays || ORDER_DEFAULT.reorderDays} hari; jangan pesan bila &gt; ${set.overDays || ORDER_DEFAULT.overDays} hari atau tidak keluar 13 bulan. Ubah di <a href="#pengaturan">Pengaturan</a>. Ini alat bantu — keputusan tetap dengan PPIC/pembelian.</p>
    <div class="order-list">${hits.map(card).join('') || (q ? '<div class="empty-state"><b>Tidak ditemukan</b>Coba kata lain.</div>' : '')}</div></div></section>
  <div class="grid g2" style="margin-top:18px">
    <section class="panel"><header><h2>Jangan pesan dulu <span class="pill bad">${fmt(L.over.length)}</span></h2><p>Stok berlebih atau dead stock. Urut dari cakupan terlama.</p></header><div class="pad">${tbl(L.over)}</div></section>
    <section class="panel"><header><h2>Perlu dipesan <span class="pill warn">${fmt(L.need.length)}</span></h2><p>Barang aktif yang stoknya hampir habis.</p></header><div class="pad">${tbl(L.need)}</div></section>
  </div>`;
}
function exportOrder() {
  const s = getState(), v = view(), L = orderLists(v, s.settings);
  download(`cek-pesan-lokatika-${today()}.csv`, csv([['kode_barang', 'nama', 'satuan', 'abc', 'fsn', 'zona', 'stok_sistem', 'keluar_per_bulan', 'cukup_hari', 'saran', 'alasan'],
    ...L.rows.filter(r => r.stock > 0 || r.it.xd > 0).map(r => [r.it.c, r.it.n, r.it.u, r.it.abc, r.it.fsn, r.it.z, r.stock, Math.round((r.it.xd || 0) * 30), r.cover === null ? '' : Math.round(r.cover), r.label, r.why])]), 'text/csv;charset=utf-8');
}

// ====================== Indikator loop CLD ======================
function cldSection() {
  const s = getState(), v = view(), O = ops(30), a = actions(s, v), L = orderLists(v, s.settings), c = compareStats();
  const pcsStock = v.items.filter(i => i.u === 'PCS'), deadP = pcsStock.filter(i => i.z === 'Z4').reduce((t, i) => t + Math.max(0, v.stock[i.c]), 0), allP = pcsStock.reduce((t, i) => t + Math.max(0, v.stock[i.c]), 0);
  const need = v.items.filter(needsSlot), coded = need.filter(i => v.slotOf[i.c]).length;
  const card = (loop, cls, t, val, note) => `<div class="cld-card ${cls}"><span class="loop">${loop}</span><b>${val}</b><span class="t">${t}</span><small>${note}</small></div>`;
  return `<div class="section-title">Indikator loop CLD <span>Setiap loop di diagram sebab-akibat punya angka pantau · 30 hari terakhir untuk data iPad</span></div>
  <div class="cld-grid">
    ${card('B2', 'bal', 'Cakupan kode lokator', pct(coded / need.length, 0), `${fmt(coded)} dari ${fmt(need.length)} SKU perlu box sudah punya kode.`)}
    ${card('R4', 'rein', 'Jarak ambil lebih dekat', pct(1 - c.kini.vol / c.eks.vol, 0), 'Tertimbang pengeluaran, sistem sekarang vs eksisting.')}
    ${card('B3', 'bal', 'Kecocokan hitung (IRA)', O.ira === null ? '—' : pct(O.ira, 0), O.ira === null ? 'Muncul setelah hitung fisik di iPad.' : `${O.counts} hitung fisik.`)}
    ${card('R2', 'rein', 'Ambil terverifikasi scan', O.verified === null ? '—' : pct(O.verified, 0), 'Menekan salah ambil & selisih data.')}
    ${card('R2', 'rein', 'Waktu cari rata-rata', O.findAvg === null ? '—' : `${fmt(Math.round(O.findAvg))} dtk`, 'Dari buka tugas sampai jumlah dicatat.')}
    ${card('B1', 'bal', 'Box jatuh tempo hitung', fmt(a.countDue.length), 'Jadwal hitung siklus ABC.')}
    ${card('R1', 'rein', 'SKU jangan dipesan', fmt(L.over.length), `Dead stock = ${pct(allP ? deadP / allP : 0, 0)} stok PCS.`)}
    ${card('R3', 'rein', 'Barang rusak/basah/debu', fmt(a.damaged.length), `${fmt(a.wet.length)} SKU di segmen rawan bocor.`)}
  </div>`;
}

// ====================== render ======================
function render() {
  route = (location.hash.slice(1) || 'ringkasan').split('/')[0];
  const page = NAV.find(n => n[0] === route) || NAV[0];
  $('#nav').innerHTML = NAV_GROUPS.map(g => `<div class="nav-group"><div class="nav-group-title">${g.title}</div>${g.ids.map(id => { const [h, ic, t] = NAV.find(n => n[0] === id); const active = h === page[0]; return `<a href="#${h}" class="${active ? 'on' : ''}" ${active ? 'aria-current="page"' : ''}>${ico(ic)}<span>${t}</span></a>`; }).join('')}</div>`).join('') + `<div class="nav-group nav-other"><div class="nav-group-title">AKSES LAIN</div><a href="./" target="_blank" rel="noopener">${ico('ipad')}<span>Aplikasi iPad</span><span class="nav-external" aria-hidden="true">↗</span></a><a href="hp.html" target="_blank" rel="noopener">${ico('ipad')}<span>Halaman HP</span><span class="nav-external" aria-hidden="true">↗</span></a></div>`;
  const online = getMode() === 'server';
  const adminLabel = session?.nama || session?.user || 'Admin';
  $('#side-foot').innerHTML = `<div class="side-status ${online ? '' : 'off'}"><span class="side-status-dot"></span><span>${online ? 'Tersinkron dengan iPad & HP' : 'Mode perangkat lokal'}</span></div><div class="side-revision">${online ? 'Perubahan tampil di semua perangkat.' : 'Data tersimpan di browser ini.'} <span>Revisi ${getState().rev}</span></div>` + (session ? `<div class="side-profile"><span class="side-avatar">${esc(adminLabel.trim().slice(0, 1).toUpperCase())}</span><span class="side-person"><b>${esc(adminLabel)}</b><small>Administrator</small></span><button type="button" class="side-logout" data-act="logout" aria-label="Keluar dari akun" title="Keluar dari akun"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></svg></button></div>` : '');
  $('#title').textContent = page[2];
  $('#crumb').textContent = page[2];
  $('#bar-right').innerHTML = route === 'ringkasan' ? `<span class="pill">Analisis ${esc(getData().meta.period)}</span>` : route === 'denah' ? '<button class="btn small" data-act="export-lokator">Unduh kode lokator</button>' : '';
  document.title = `${page[2]} · Lokatika Kendali`;
  const pages = { ringkasan: dashboard, rekomendasi: recPage, pesan: orderPage, denah: layoutPage, sku: skuPage, label: labelPage, transaksi: txPage, pengaturan: settingsPage };
  $('#main').innerHTML = pages[page[0]]();
  bind();
}

function bind() {
  if (route === 'denah') bindLayout();
  $$('tr[data-sku]').forEach(tr => tr.onclick = () => skuDialog(tr.dataset.sku));
  $$('[data-f]').forEach(s => s.onchange = () => { ui[s.dataset.f] = s.value; ui.page = 1; if(s.dataset.f.startsWith('lbl'))ui.lblPage=1; render(); });
  const sq = $('#sku-q'); if (sq) sq.oninput = debounce(() => { ui.q = sq.value; ui.page = 1; const pos = sq.selectionStart; render(); const n = $('#sku-q'); n.focus(); n.setSelectionRange(pos, pos); }, 180);
  const tq = $('#tx-q'); if (tq) tq.oninput = debounce(() => { ui.txQ = tq.value; const pos = tq.selectionStart; render(); const n = $('#tx-q'); n.focus(); n.setSelectionRange(pos, pos); }, 180);
  const oq = $('#order-q'); if (oq) oq.oninput = debounce(() => { ui.oq = oq.value; const pos = oq.selectionStart; render(); const n = $('#order-q'); n.focus(); n.setSelectionRange(pos, pos); }, 200);
  const lq=$('#label-q');if(lq)lq.onchange=()=>{ui.lblQ=lq.value;ui.lblPage=1;render();};
  const lp=$('#label-page');if(lp)lp.onchange=()=>{ui.lblPage=+lp.value;render();};
  const lo = $('#lbl-only'); if (lo) lo.onchange = () => { ui.lblOnly = lo.checked; render(); };
  const pf = $('#pw-form'); if (pf) pf.onsubmit = async e => {
    e.preventDefault(); const f = new FormData(pf);
    if (f.get('new') !== f.get('new2')) return toast('Ulangi password baru belum sama.', true);
    const r = await changePassword(f.get('old'), f.get('new'));
    if (r.ok) { pf.reset(); toast('Password diganti. Sesi lain akan diminta login ulang.'); } else toast(r.error, true);
  };
  const af = $('#acc-form'); if (af) af.onsubmit = async e => {
    e.preventDefault(); const btn = af.querySelector('button.primary'); btn.disabled = true;
    try { await accountSubmit(Object.fromEntries(new FormData(af))); render(); } catch (err) { toast(err.message, true); btn.disabled = false; }
  };
  const sf = $('#set-form'); if (sf) sf.onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(sf));
    try { if (f.baseUrl && !/^https?:\/\/[^/]+/.test(f.baseUrl)) throw Error('Alamat harus diawali http:// atau https://');
      await mutate(s => { s.settings.tolerance = Math.max(0, +f.tolerance || 0); s.settings.reorderDays = Math.max(1, +f.reorderDays || ORDER_DEFAULT.reorderDays); s.settings.overDays = Math.max(s.settings.reorderDays + 1, +f.overDays || ORDER_DEFAULT.overDays); s.settings.baseUrl = f.baseUrl.trim().replace(/\/$/, ''); logEvent(s, adminName(), 'Pengaturan diperbarui'); });
      toast('Pengaturan tersimpan.'); render(); } catch (err) { toast(err.message, true); } };
  const rs = $('#restore'); if (rs) rs.onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const next = JSON.parse(await f.text()); if (!confirm(`Ganti seluruh data dengan backup ini (${next.tx?.length ?? 0} transaksi)?`)) return; await replaceState(next); toast('Backup dipulihkan.'); render(); } catch (err) { toast('Backup tidak valid: ' + err.message, true); } finally { e.target.value = ''; } };
}

const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };

function exportLokator() {
  const v = view(), s = getState();
  const rows = [...v.slots].sort((a, b) => a.code.localeCompare(b.code)).flatMap(x => { const l = contents(x.code); return (l.length ? l : [null]).map(it => [x.code, x.rack, x.bay, x.level, x.box, Math.round(x.dist), it?.c || '', it?.n || '', it?.u || '', it?.z || '', it?.abc || '', it?.fsn || '', it?.tor ?? '', it?.x ?? '', it ? v.stock[it.c] : '']); });
  download(`kode-lokator-gudang-etiket-${today()}.csv`, csv([['kode_lokator', 'rak', 'bay', 'tingkat', 'box', 'jarak_dari_pintu', 'kode_barang', 'nama_barang', 'satuan', 'zona', 'abc', 'fsn', 'tor_sep', 'keluar_sep', 'stok_sistem'], ...rows]), 'text/csv;charset=utf-8');
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'logout') { await logout(); return location.replace('login.html'); }
  if (a.startsWith('acc-')) { try { await accountAction(a, b.dataset.arg); } catch (err) { toast(err.message, true); } return; }
  try {
    if (a === 'reslot') reslotDialog(b.dataset.arg || 'hot');
    if (a === 'rec-csv') exportRecs();
    if (a === 'rak-csv') exportRak();
    if (a === 'order-csv') exportOrder();
    if (a === 'fill') { const s = getState(), r = fillMissing(view().items, s.layout, s.assign); await mutate(x => { x.assign = r.assign; logEvent(x, adminName(), `${r.placed.length} SKU tanpa box ditempatkan otomatis`); }); toast(`${r.placed.length} SKU ditempatkan.`); render(); }
    if (a === 'add-seg') { await mutate(s => { const used = new Set(s.layout.segments.map(g => g.rack)), r = 'IJKLMNOPQRSTUVWXYZ'.split('').find(x => !used.has(x)) || 'Z'; const id = r + Date.now().toString(36).slice(-3); s.layout.segments.push({ id, rack: r, from: 1, to: 3, x: 470, y: 1500, w: 54, h: 240, levels: 2, boxes: 6 }); ui.seg = id; logEvent(s, adminName(), `Segmen rak ${r} ditambahkan`); }); ui.edit = true; render(); }
    if (a === 'del-seg') { if (!confirm('Hapus segmen ini? SKU di dalamnya akan kehilangan box.')) return; await mutate(s => { const sg = s.layout.segments.find(g => g.id === ui.seg); s.layout.segments = s.layout.segments.filter(g => g !== sg); const valid = new Set(slotsOf(s.layout).map(x => x.code)); for (const k of Object.keys(s.assign)) if (!valid.has(k)) delete s.assign[k]; logEvent(s, adminName(), `Segmen ${sg.id} (rak ${sg.rack}) dihapus`); }); ui.seg = getState().layout.segments[0]?.id; render(); }
    if (a === 'pg') { ui.page += +b.dataset.arg; render(); window.scrollTo(0, 0); }
    if (a === 'print') window.print();
    if(a==='label-prev'){ui.lblPage--;render();}
    if(a==='label-next'){ui.lblPage++;render();}
    if(a==='label-all')await exportAllLabels();
    if(a==='label-index'){const rows=labelRows(),base=baseUrl();download('Lokatika-indeks-label.csv',csv([['jenis','kode','nama','satuan','lokator_usulan','qr'],...rows.map(x=>[x.kind,x.id,x.name,x.unit,x.slot,qrTarget(base,x)])]),'text/csv;charset=utf-8');}
    if (a === 'tx-csv') download(`transaksi-lokatika-${today()}.csv`, csv([['waktu', 'kegiatan', 'kode_barang', 'nama', 'jumlah', 'satuan', 'delta_stok', 'box', 'box_tujuan', 'petugas', 'waktu_temu_detik', 'dipindai', 'kondisi', 'referensi', 'catatan'], ...txRows().map(t => [t.at, TX[t.type], t.sku, itemOf(t.sku)?.n || '', t.qty, t.unit, t.d, t.slot, t.to, t.by, t.dur ? Math.round(t.dur / 1000) : '', t.verified === undefined ? '' : t.verified ? 'ya' : 'tidak', t.cond ? (CONDITIONS[t.cond] || t.cond) : '', t.ref, t.note])]), 'text/csv;charset=utf-8');
    if (a === 'adjust') adjustDialog();
    if (a === 'export-lokator') exportLokator();
    if (a === 'backup') download(`lokatika-backup-${today()}.json`, JSON.stringify(getState(), null, 1));
    if (a === 'reset') { if (!confirm('Hapus semua transaksi & perubahan, lalu buat layout usulan dari data 13 bulan?')) return; await replaceState(freshState(getData().items)); toast('Data dimulai ulang.'); render(); }
  } catch (err) { toast(err.message, true); }
});

// tooltip untuk grafik (mouse & sentuh)
const tip = $('#tip');
document.addEventListener('pointermove', e => { const t = e.target.closest?.('[data-tip]'); if (!t) { tip.classList.remove('on'); return; } tip.innerHTML = t.dataset.tip; tip.classList.add('on'); const r = tip.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - r.width - 10, e.clientX + 14) + 'px'; tip.style.top = Math.max(10, e.clientY - r.height - 12) + 'px'; });
document.addEventListener('pointerleave', () => tip.classList.remove('on'));
const setMenuOpen = open => {
  $('#side').classList.toggle('open', open);
  document.body.classList.toggle('nav-open', open);
  $('#menu').setAttribute('aria-expanded', String(open));
  $('#menu').setAttribute('aria-label', open ? 'Tutup menu navigasi' : 'Buka menu navigasi');
};
$('#menu').onclick = () => setMenuOpen(!$('#side').classList.contains('open'));
$('#nav-backdrop').onclick = () => setMenuOpen(false);
window.addEventListener('keydown', e => { if (e.key === 'Escape') setMenuOpen(false); });
window.addEventListener('hashchange', () => { setMenuOpen(false); render(); window.scrollTo(0, 0); });
onChange(() => { if (!$('#dialog')?.open && !document.activeElement?.matches('input,textarea,select') && !$('.drag-ghost')) render(); });

setClient('backoffice');
setInterval(() => { if (route === 'ringkasan' && !document.hidden) loadPresence(); }, 15000);
mountSync(document.getElementById('sync-pill'));
boot().then(async () => { session = await window.__session; try { info = await (await fetch('api/info')).json(); info.ai = await (await fetch('api/ai')).json(); } catch {} render(); loadPresence(); })
  .catch(err => { $('#main').innerHTML = `<div class="empty-state"><b>Backoffice belum bisa dibuka</b>${esc(err.message)}</div>`; });
