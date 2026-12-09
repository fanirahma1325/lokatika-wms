// Lokatika — ringkasan transaksi & grafik bersama (Backoffice, iPad, HP).
// Semua angka dihitung dari state.tx yang sama (tersinkron lewat server).
import { getState, getData, view, itemOf, TX } from './store.js';
import { esc, fmt, tag, csv, download, today } from './ui.js';
import { downloadXlsx } from './xlsx.js';

export const PERIODS = [['hari', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari'], ['bulan', 'Bulan ini'], ['semua', 'Semua']];
export const TYPE_ORDER = ['out', 'in', 'count', 'relocate', 'adjust'];
export const TYPE_SHORT = { out: 'Ambil', in: 'Masuk', count: 'Hitung', relocate: 'Pindah', adjust: 'Koreksi' };
const DAY = 864e5;

export function since(p) {
  if (p === 'semua') return 0;
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (p === 'bulan') d.setDate(1);
  else if (p !== 'hari') d.setDate(d.getDate() - (Number(p) - 1));
  return d.getTime();
}
// Periode: string ('hari','7','30','bulan','semua') atau objek { p, from, to } — p 'range' memakai tanggal dari–sampai (YYYY-MM-DD, inklusif).
const dayStart = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export function bounds(per) {
  const o = typeof per === 'string' ? { p: per } : (per || { p: 'semua' });
  if (o.p === 'range' && (o.from || o.to)) return [o.from ? dayStart(o.from) : 0, o.to ? dayStart(o.to) + 864e5 - 1 : Infinity];
  return [since(o.p === 'range' ? 'semua' : o.p), Infinity];
}
export const inPeriod = (t, per) => { const [a, b] = bounds(per), x = new Date(t.at).getTime(); return x >= a && x <= b; };
export const picks = (per = 'hari', by = '') => getState().tx.filter(t => t.type === 'out' && inPeriod(t, per) && (!by || t.by === by));
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dmy = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
export function periodLabel(per) {
  const o = typeof per === 'string' ? { p: per } : per;
  if (o.p === 'range') return o.from && o.to ? (o.from === o.to ? dmy(o.from) : `${dmy(o.from)} – ${dmy(o.to)}`) : o.from ? `sejak ${dmy(o.from)}` : o.to ? `sampai ${dmy(o.to)}` : 'Semua';
  return (PERIODS.find(x => x[0] === o.p) || [, 'Semua'])[1];
}
export function periodSlug(per) {
  const o = typeof per === 'string' ? { p: per } : per;
  if (o.p === 'range') return `${o.from || 'awal'}_sd_${o.to || today()}`;
  if (o.p === 'hari') return today();
  if (o.p === 'bulan') return today().slice(0, 7);
  return o.p === 'semua' ? 'semua' : `${o.p}-hari-sd-${today()}`;
}
// Seri harian yang mengikuti periode (dibatasi 62 hari agar grafik terbaca)
export function seriesFor(per, rows) {
  const o = typeof per === 'string' ? { p: per } : per;
  let [a, b] = bounds(o); const end = b === Infinity ? new Date() : new Date(b);
  if (!a) { const first = rows.length ? Math.min(...rows.map(t => new Date(t.at).getTime())) : Date.now(); a = first; }
  const days = Math.max(1, Math.min(62, Math.round((new Date(end).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / 864e5) + 1));
  return daily(days, rows, end);
}
// Kontrol periode: tombol cepat + rentang tanggal. pre = awalan atribut data (mis. 'p' → data-pp, data-pfrom, data-pto)
export function periodControls(per, pre, extra = '') {
  const t = ymd(new Date());
  return `<div class="lk-period"><div class="lk-chips" role="tablist">${PERIODS.map(([k, l]) => `<button type="button" class="${per.p === k ? 'on' : ''}" data-${pre}p="${k}" role="tab" aria-selected="${per.p === k}">${l}</button>`).join('')}</div>
    <div class="lk-range ${per.p === 'range' ? 'on' : ''}"><span>Tanggal</span><input type="date" data-${pre}from value="${esc(per.from || '')}" max="${t}" aria-label="Dari tanggal"><i>–</i><input type="date" data-${pre}to value="${esc(per.to || '')}" max="${t}" aria-label="Sampai tanggal">${per.p === 'range' ? `<button type="button" class="lk-x" data-${pre}p="${PERIODS[0][0]}" aria-label="Hapus rentang tanggal">×</button>` : ''}</div>${extra}</div>`;
}
export function bindPeriod(root, pre, per, rerender) {
  root.querySelectorAll(`[data-${pre}p]`).forEach(b => b.onclick = () => { per.p = b.getAttribute(`data-${pre}p`); if (per.p !== 'range') { per.from = ''; per.to = ''; } per.n = 0; rerender(); });
  const f = root.querySelector(`[data-${pre}from]`), t = root.querySelector(`[data-${pre}to]`);
  const apply = () => { per.from = f.value; per.to = t.value; if (per.from && per.to && per.from > per.to) [per.from, per.to] = [per.to, per.from]; per.p = (per.from || per.to) ? 'range' : 'hari'; per.n = 0; rerender(); };
  if (f) f.onchange = apply; if (t) t.onchange = apply;
}
export const exportButtons = (pre = 'x') => `<div class="lk-export"><span>Simpan</span><button type="button" data-${pre}exp="xlsx" title="Unduh file Excel (.xlsx)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M9 12l4 5m0-5-4 5"/></svg>Excel</button><button type="button" data-${pre}exp="csv" title="Unduh file CSV"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>CSV</button></div>`;
// Simpan tabel: Excel (semua sheet) atau CSV (sheet pertama)
export function saveTable(base, sheets, kind) {
  if (kind === 'xlsx') return downloadXlsx(`${base}.xlsx`, sheets);
  download(`${base}.csv`, csv(sheets[0].rows), 'text/csv;charset=utf-8');
}
const localTime = iso => { const d = new Date(iso); return `${ymd(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function txSheet(rows, name = 'Transaksi') {
  return { name, rows: [['Tanggal & jam', 'Kegiatan', 'Kode barang', 'Nama barang', 'Jumlah', 'Satuan', 'Perubahan stok', 'Box', 'Box tujuan', 'Petugas', 'Dipindai', 'Waktu temu (dtk)', 'Catatan'],
    ...rows.map(t => [localTime(t.at), TX[t.type] || t.type, t.sku, itemOf(t.sku)?.n || '', t.type === 'relocate' ? '' : Number(t.qty) || 0, t.unit || '', t.d ? Number(t.d) : '', t.slot || '', t.to || '', t.by || '', t.type === 'out' ? (t.verified ? 'ya' : 'tidak') : '', t.dur ? Math.round(t.dur / 1000) : '', [t.ref, t.note].filter(Boolean).join(' · ')])] };
}
export function exportTx(rows, per, kind) {
  const sheets = [txSheet(rows)];
  const per2 = byType(rows).filter(x => x.n).map(x => [TX[x.k], x.n]);
  sheets.push({ name: 'Ringkasan', rows: [['Periode', periodLabel(per)], ['Jumlah transaksi', rows.length], ...per2, ['Diekspor', localTime(new Date().toISOString())]] });
  saveTable(`transaksi-lokatika_${periodSlug(per)}`, sheets, kind);
}
export function exportPicks(st, me, kind) {
  const rows = picks(st, st.mine ? me : ''), agg = aggregate(rows);
  saveTable(`barang-keluar_${periodSlug(st)}`, [
    { name: 'Rekap per barang', rows: [['Kode barang', 'Nama barang', 'Jumlah keluar', 'Satuan', 'Kali ambil', 'Box terakhir', 'Petugas', 'Terakhir diambil'], ...agg.map(r => [r.sku, r.it?.n || '', r.qty, r.unit || '', r.n, r.slot || '', [...r.by].join(', '), localTime(r.last)])] },
    txSheet(rows, 'Rincian pengambilan'),
  ], kind);
}


export function aggregate(rows) {
  const m = new Map();
  for (const t of rows) {
    let r = m.get(t.sku);
    if (!r) { r = { sku: t.sku, it: itemOf(t.sku), qty: 0, n: 0, last: t.at, by: new Set(), slot: t.slot, unit: t.unit }; m.set(t.sku, r); }
    r.qty += Number(t.qty) || 0; r.n++; r.by.add(t.by);
    if (t.at > r.last) { r.last = t.at; r.slot = t.slot || r.slot; }
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.qty - a.qty);
}
export function unitTotals(rows) {
  const u = {};
  for (const t of rows) u[t.unit || '-'] = (u[t.unit || '-'] || 0) + (Number(t.qty) || 0);
  return Object.entries(u).sort((a, b) => b[1] - a[1]);
}
export function daily(days = 14, rows = getState().tx, end = new Date()) {
  const start = new Date(end); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (days - 1));
  const out = Array.from({ length: days }, (_, i) => { const d = new Date(start.getTime() + i * DAY); return { d, n: 0, out: 0, in: 0, count: 0, relocate: 0, adjust: 0 }; });
  for (const t of rows) {
    const i = Math.floor((new Date(t.at).getTime() - start.getTime()) / DAY);
    if (i >= 0 && i < days) { out[i][t.type] = (out[i][t.type] || 0) + 1; out[i].n++; }
  }
  return out;
}
export function byHour(rows) { const h = Array(24).fill(0); rows.forEach(t => h[new Date(t.at).getHours()]++); return h; }
export function byUser(rows) { const m = {}; rows.forEach(t => m[t.by] = (m[t.by] || 0) + 1); return Object.entries(m).map(([by, n]) => ({ by, n })).sort((a, b) => b.n - a.n); }
export function byType(rows) { const m = {}; rows.forEach(t => m[t.type] = (m[t.type] || 0) + 1); return TYPE_ORDER.map(k => ({ k, n: m[k] || 0 })); }
const ago = iso => { const s = (Date.now() - new Date(iso).getTime()) / 1000; if (s < 60) return 'baru saja'; if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`; if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`; return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }); };
export const timeAgo = ago;
const dayLbl = d => `${d.getDate()}/${d.getMonth() + 1}`;

// ---------------- grafik SVG (warna lewat kelas CSS .s-out, .s-in, …) ----------------
export function stackChart(days, { h = 190, keys = TYPE_ORDER } = {}) {
  const W = 640, H = h, L = 30, R = 6, T = 8, B = 26, max = Math.max(3, ...days.map(x => keys.reduce((s, k) => s + (x[k] || 0), 0)));
  const bw = (W - L - R) / days.length, y = v => T + (1 - v / max) * (H - T - B), step = days.length > 16 ? 3 : days.length > 8 ? 2 : 1;
  const bars = days.map((x, i) => {
    let acc = 0;
    const segs = keys.map(k => { const v = x[k] || 0; if (!v) return ''; const y1 = y(acc + v), y0 = y(acc); acc += v; return `<rect class="s-${k}" x="${(L + i * bw + bw * .18).toFixed(1)}" y="${y1.toFixed(1)}" width="${(bw * .64).toFixed(1)}" height="${Math.max(0, y0 - y1).toFixed(1)}" rx="2"/>`; }).join('');
    const tip = `${x.d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })}: ${keys.filter(k => x[k]).map(k => `${x[k]} ${TYPE_SHORT[k].toLowerCase()}`).join(', ') || 'tidak ada'}`;
    return `${segs}<rect class="hit-zone" x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" data-tip="${esc(tip)}"><title>${esc(tip)}</title></rect>${i % step === 0 || i === days.length - 1 ? `<text x="${L + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${dayLbl(x.d)}</text>` : ''}`;
  }).join('');
  const grid = [0, .5, 1].map(f => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end">${Math.round(max * f)}</text>`).join('');
  return `<svg class="chart lk-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Transaksi per hari">${grid}${bars}</svg>`;
}
export function legend(keys = TYPE_ORDER) { return `<div class="lk-legend">${keys.map(k => `<span><i class="s-${k}"></i>${TYPE_SHORT[k]}</span>`).join('')}</div>`; }

export function hourChart(rows, { h = 150 } = {}) {
  const hrs = byHour(rows), from = 6, to = 22, list = hrs.slice(from, to + 1), max = Math.max(2, ...list);
  const W = 640, H = h, L = 24, R = 6, T = 8, B = 24, bw = (W - L - R) / list.length, y = v => T + (1 - v / max) * (H - T - B);
  return `<svg class="chart lk-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Per jam">${list.map((v, i) => `<rect class="s-out" x="${L + i * bw + bw * .2}" y="${y(v)}" width="${bw * .6}" height="${Math.max(0, H - B - y(v))}" rx="2"><title>${from + i}.00: ${v}</title></rect>${i % 2 === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - 7}" text-anchor="middle">${from + i}</text>` : ''}`).join('')}<line class="grid-l" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/></svg>`;
}

export function hbars(list, { cls = 's-out', fmtv = v => fmt(v), max = null } = {}) {
  if (!list.length) return '<p class="lk-empty-s">Belum ada data.</p>';
  const m = max || Math.max(...list.map(x => x.v), 1);
  return `<div class="lk-hbars">${list.map(x => `<div class="lk-hbar"${x.sku ? ` data-sku="${esc(x.sku)}"` : ''}><span class="l"><b>${esc(x.label)}</b>${x.sub ? `<small>${x.sub}</small>` : ''}</span><span class="t"><i class="${x.cls || cls}" style="width:${Math.max(2, x.v / m * 100).toFixed(1)}%"></i></span><span class="v">${fmtv(x.v)}</span></div>`).join('')}</div>`;
}

export function donut(parts, { size = 150, label = '', sub = '' } = {}) {
  const tot = parts.reduce((s, p) => s + p.n, 0), r = 52, c = 2 * Math.PI * r; let off = 0;
  const arcs = tot ? parts.filter(p => p.n).map(p => { const len = p.n / tot * c; const s = `<circle class="s-${p.k}" r="${r}" cx="70" cy="70" fill="none" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 70 70)"><title>${TYPE_SHORT[p.k]}: ${p.n}</title></circle>`; off += len; return s; }).join('') : `<circle r="${r}" cx="70" cy="70" fill="none" stroke="var(--line, #e5e7e2)" stroke-width="18"/>`;
  return `<div class="lk-donut"><svg viewBox="0 0 140 140" width="${size}" height="${size}" role="img" aria-label="Komposisi transaksi">${arcs}<text x="70" y="68" text-anchor="middle" class="d-v">${fmt(label === '' ? tot : label)}</text><text x="70" y="86" text-anchor="middle" class="d-s">${esc(sub || 'transaksi')}</text></svg>
  <ul>${parts.map(p => `<li><i class="s-${p.k}"></i>${TYPE_SHORT[p.k]}<b>${fmt(p.n)}</b></li>`).join('')}</ul></div>`;
}

// ---------------- tampilan "Stok terambil" (dipakai 3 aplikasi) ----------------
// st = { p: 'hari'|'7'|'30'|'semua', mine: bool, log: bool }
export function pickedView(st, { me = '', exportBtn = false, compact = false } = {}) {
  const rows = picks(st, st.mine ? me : ''), agg = aggregate(rows), units = unitTotals(rows), users = byUser(rows);
  const ver = rows.length ? rows.filter(t => t.verified).length / rows.length : null;
  const chips = periodControls(st, 'p', `<div class="lk-period-r">${me ? `<button type="button" class="lk-mine ${st.mine ? 'on' : ''}" data-pmine="1">Hanya saya</button>` : ''}${exportButtons('p')}</div>`);
  const stat = (v, l, s = '') => `<div class="lk-stat"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const stats = `<div class="lk-stats">${stat(fmt(rows.length), 'kali ambil')}${stat(fmt(agg.length), 'SKU berbeda')}${stat(units.length ? fmt(units[0][1]) : '0', units.length ? esc(units[0][0]) + ' keluar' : 'jumlah keluar', units.length > 1 ? units.slice(1, 3).map(([u, q]) => `${fmt(q)} ${esc(u)}`).join(' · ') : '')}${stat(ver === null ? '—' : Math.round(ver * 100) + '%', 'dipindai', 'verifikasi label box')}</div>`;
  if (!rows.length) return `${chips}${stats}<div class="lk-empty"><b>Belum ada barang keluar</b><span>${st.p === 'hari' ? 'Hari ini belum ada pengambilan.' : `Tidak ada pengambilan pada periode ${esc(periodLabel(st))}.`} Catat lewat menu Ambil di iPad atau HP.</span></div>`;
  const top = agg.slice(0, compact ? 5 : 8).map(r => ({ label: r.it?.n || r.sku, sub: `${esc(r.sku)} · ${fmt(r.qty)} ${esc(r.unit || '')}`, v: r.n, sku: r.sku }));
  const charts = compact ? '' : `<div class="lk-grid2">
    <section class="lk-card"><h3>Paling sering diambil</h3>${hbars(top, { fmtv: v => `${v}×` })}</section>
    <section class="lk-card"><h3>${st.p === 'hari' || (st.p === 'range' && st.from && st.from === st.to) ? 'Per jam' : 'Per hari'} · ${esc(periodLabel(st))}</h3>${st.p === 'hari' || (st.p === 'range' && st.from && st.from === st.to) ? hourChart(rows) : stackChart(seriesFor(st, rows), { keys: ['out'], h: 170 })}
      ${users.length ? `<div class="lk-users">${users.slice(0, 4).map(u => `<span>${esc(u.by)} <b>${u.n}</b></span>`).join('')}</div>` : ''}</section></div>`;
  const table = `<section class="lk-card lk-tablecard"><div class="lk-card-h"><h3>Rekap per barang</h3><button type="button" class="lk-link" data-plog="1">${st.log ? 'Tampilkan rekap' : 'Lihat rincian'}</button></div>
    ${st.log
      ? `<ul class="lk-log">${rows.slice(0, 80).map(t => { const it = itemOf(t.sku); return `<li data-sku="${esc(t.sku)}"><span class="lk-log-q">−${fmt(t.qty)}<small>${esc(t.unit || '')}</small></span><span class="lk-log-t"><b>${esc(it?.n || t.sku)}</b><small>${esc(t.sku)} · ${tag(t.slot, 'sm')} · ${esc(t.by)}${t.verified ? ' · ✓ dipindai' : ''}</small></span><span class="lk-log-w">${ago(t.at)}</span></li>`; }).join('')}</ul>`
      : `<div class="lk-rows">${agg.slice(0, compact ? 30 : 100).map(r => `<div class="lk-row" data-sku="${esc(r.sku)}"><span class="lk-row-n"><b>${esc(r.it?.n || r.sku)}</b><small>${esc(r.sku)} · ${tag(r.slot || view().slotOf[r.sku], 'sm')}</small></span><span class="lk-row-q"><b>${fmt(r.qty)}</b><small>${esc(r.unit || '')}</small></span><span class="lk-row-m"><b>${r.n}×</b><small>${ago(r.last)}</small></span></div>`).join('')}</div>`}</section>`;
  return `${chips}${stats}${charts}${table}`;
}
export function bindPicked(root, st, rerender, onItem, me = '') {
  bindPeriod(root, 'p', st, rerender);
  root.querySelectorAll('[data-pexp]').forEach(b => b.onclick = () => exportPicks(st, me, b.dataset.pexp));
  root.querySelectorAll('[data-pmine]').forEach(b => b.onclick = () => { st.mine = !st.mine; rerender(); });
  root.querySelectorAll('[data-plog]').forEach(b => b.onclick = () => { st.log = !st.log; rerender(); });
  if (onItem) root.querySelectorAll('.lk-row[data-sku], .lk-log li[data-sku], .lk-hbar[data-sku]').forEach(el => el.onclick = () => onItem(el.dataset.sku));
}

// Ringkasan transaksi hari ini (untuk header Backoffice & Tika)
export function todaySummary() {
  const rows = getState().tx.filter(t => inPeriod(t, 'hari'));
  const p = rows.filter(t => t.type === 'out');
  return { n: rows.length, picks: p.length, puts: rows.filter(t => t.type === 'in').length, counts: rows.filter(t => t.type === 'count').length, sku: new Set(p.map(t => t.sku)).size, users: new Set(rows.map(t => t.by)).size, units: unitTotals(p), top: aggregate(p).slice(0, 5) };
}
export { TX };

// ---------------- tampilan "Stok gudang" (jumlah barang yang ada sekarang) ----------------
// st = { tab: 'stok'|'keluar', q, f: 'semua'|'ada'|'tipis'|'habis', sort: 'stok'|'nama'|'zona', n, cat, p, mine, log }
const ZR = { Z1: 0, Z2: 1, Z3: 2, Z4: 3, Z0: 4 };
export function stockRows(st) {
  const v = view(), days = getData()?.meta?.days || 395, q = (st.q || '').trim().toUpperCase();
  const rows = v.items.map(it => {
    const s = Math.max(0, v.stock[it.c] || 0), rate = it.x > 0 ? it.x / days : 0, cover = rate ? s / rate : Infinity;
    const status = s <= 0 ? 'habis' : cover < 7 ? 'tipis' : 'aman';
    return { it, s, cover, status, slot: v.slotOf[it.c] || '' };
  });
  return rows.filter(r => (!q || `${r.it.c} ${r.it.n} ${r.slot}`.toUpperCase().includes(q))
    && (!st.cat || r.it.cat === st.cat)
    && (st.f === 'semua' || !st.f || (st.f === 'ada' ? r.s > 0 : r.status === st.f)))
    .sort(st.sort === 'nama' ? (a, b) => a.it.n.localeCompare(b.it.n) : st.sort === 'zona' ? (a, b) => (ZR[a.it.z] ?? 9) - (ZR[b.it.z] ?? 9) || b.s - a.s : (a, b) => b.s - a.s);
}
export function stockSummary() {
  const v = view(), days = getData()?.meta?.days || 395, units = {}, cats = {};
  let ada = 0, habis = 0, tipis = 0;
  for (const it of v.items) {
    const s = Math.max(0, v.stock[it.c] || 0), rate = it.x > 0 ? it.x / days : 0;
    if (s > 0) { ada++; units[it.u] = (units[it.u] || 0) + s; if (rate && s / rate < 7) tipis++; } else habis++;
    if (s > 0 && it.u === 'PCS') cats[it.cat || 'Lainnya'] = (cats[it.cat || 'Lainnya'] || 0) + s;
  }
  return { total: v.items.length, ada, habis, tipis, units: Object.entries(units).sort((a, b) => b[1] - a[1]), cats: Object.entries(cats).sort((a, b) => b[1] - a[1]) };
}
const STATUS = { aman: ['ok', 'Aman'], tipis: ['warn', 'Menipis'], habis: ['bad', 'Habis'] };
export function stockView(st, { me = '', exportBtn = false, compact = false } = {}) {
  const tabs = `<div class="lk-tabs"><button type="button" class="${st.tab !== 'keluar' ? 'on' : ''}" data-stab="stok">Stok saat ini</button><button type="button" class="${st.tab === 'keluar' ? 'on' : ''}" data-stab="keluar">Barang keluar</button></div>`;
  if (st.tab === 'keluar') return tabs + pickedView(st, { me, exportBtn, compact });
  const S = stockSummary(), rows = stockRows(st), n = st.n || (compact ? 20 : 50);
  const stat = (v, l, s = '', cls = '', f = '') => `<${f ? `button type="button" data-sf="${f}"` : 'div'} class="lk-stat ${cls} ${f && st.f === f ? 'on' : ''}"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</${f ? 'button' : 'div'}>`;
  const stats = `<div class="lk-stats stock">${stat(fmt(S.units[0]?.[1] || 0), `${esc(S.units[0]?.[0] || 'PCS')} di gudang`, S.units.slice(1, 3).map(([u, q]) => `${fmt(q)} ${esc(u)}`).join(' · '), 'hero')}${stat(fmt(S.ada), 'SKU ada stok', `dari ${fmt(S.total)} SKU`, '', 'ada')}${stat(fmt(S.tipis), 'menipis', 'cukup < 7 hari', 'warn', 'tipis')}${stat(fmt(S.habis), 'habis', 'stok 0', 'bad', 'habis')}</div>`;
  const maxCat = Math.max(1, ...S.cats.map(c => c[1]));
  const catCard = compact ? '' : `<section class="lk-card"><h3>Stok PCS per jenis barang</h3>${hbars(S.cats.slice(0, 8).map(([c, q]) => ({ label: c, v: q, cls: 's-in' })), { max: maxCat })}</section>`;
  const filters = `<div class="lk-filter"><input type="search" class="lk-q" placeholder="Cari nama, kode, atau box…" value="${esc(st.q || '')}" aria-label="Cari stok">
    <select class="lk-sel" data-ssort aria-label="Urutkan"><option value="stok" ${st.sort === 'stok' || !st.sort ? 'selected' : ''}>Stok terbanyak</option><option value="nama" ${st.sort === 'nama' ? 'selected' : ''}>Nama A–Z</option><option value="zona" ${st.sort === 'zona' ? 'selected' : ''}>Zona</option></select>
    <select class="lk-sel" data-scat aria-label="Jenis"><option value="">Semua jenis</option>${[...new Set(view().items.map(i => i.cat).filter(Boolean))].sort().map(c => `<option ${st.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    ${exportButtons('s')}</div>`;
  const list = rows.length ? `<div class="lk-rows">${rows.slice(0, n).map(r => `<div class="lk-row stock-row" data-sku="${esc(r.it.c)}"><span class="lk-row-n"><b>${esc(r.it.n)}</b><small>${esc(r.it.c)} · ${r.slot ? tag(r.slot, 'sm') : '<em>belum ada box</em>'}</small></span><span class="lk-pill ${STATUS[r.status][0]}">${STATUS[r.status][1]}${r.status !== 'habis' && Number.isFinite(r.cover) ? `<small>${r.cover > 999 ? '>999' : fmt(Math.round(r.cover))} hr</small>` : ''}</span><span class="lk-row-q stock-q"><b>${fmt(r.s)}</b><small>${esc(r.it.u)}</small></span></div>`).join('')}</div>${rows.length > n ? `<button type="button" class="lk-more" data-smore="1">Tampilkan ${Math.min(50, rows.length - n)} lagi · ${fmt(rows.length - n)} tersisa</button>` : ''}` : '<div class="lk-empty"><b>Tidak ada barang</b><span>Ubah kata kunci atau filter.</span></div>';
  return `${tabs}${stats}${compact ? '' : `<div class="lk-grid2 stock-grid">${catCard}<section class="lk-card"><h3>Satuan di gudang</h3>${hbars(S.units.slice(0, 6).map(([u, q]) => ({ label: u, v: q })), {})}<p class="lk-note">Jumlah antar-satuan tidak dijumlahkan. Status dari laju keluar rata-rata 13 bulan.</p></section></div>`}
  <section class="lk-card lk-tablecard"><div class="lk-card-h"><h3>Daftar stok <small>${fmt(rows.length)} barang</small></h3></div>${filters}${list}</section>`;
}
export function bindStock(root, st, rerender, onItem, me = '') {
  root.querySelectorAll('[data-stab]').forEach(b => b.onclick = () => { st.tab = b.dataset.stab; rerender(); });
  if (st.tab === 'keluar') return bindPicked(root, st, rerender, onItem, me);
  root.querySelectorAll('[data-sf]').forEach(b => b.onclick = () => { st.f = st.f === b.dataset.sf ? 'semua' : b.dataset.sf; st.n = 50; rerender(); });
  const q = root.querySelector('.lk-q'); let t;
  if (q) q.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value; st.n = 0; const pos = q.selectionStart; rerender(); const nq = root.querySelector('.lk-q'); if (nq) { nq.focus(); nq.setSelectionRange(pos, pos); } }, 220); };
  const so = root.querySelector('[data-ssort]'); if (so) so.onchange = () => { st.sort = so.value; rerender(); };
  const sc = root.querySelector('[data-scat]'); if (sc) sc.onchange = () => { st.cat = sc.value; st.n = 0; rerender(); };
  root.querySelectorAll('[data-smore]').forEach(b => b.onclick = () => { st.n = (st.n || (root.querySelector('.hp-picked-wrap') ? 20 : 50)) + 50; rerender(); });
  root.querySelectorAll('[data-sexp]').forEach(b => b.onclick = () => {
    const rows = stockRows(st), S = stockSummary();
    saveTable(`stok-gudang_${today()}`, [
      { name: 'Stok gudang', rows: [['Kode barang', 'Nama barang', 'Jenis', 'Satuan', 'Stok', 'Box', 'Zona', 'Status', 'Cukup (hari)'], ...rows.map(r => [r.it.c, r.it.n, r.it.cat || '', r.it.u, r.s, r.slot, r.it.z, STATUS[r.status][1], Number.isFinite(r.cover) ? Math.round(r.cover) : ''])] },
      { name: 'Per satuan', rows: [['Satuan', 'Jumlah di gudang'], ...S.units.map(([u, q]) => [u, q])] },
      { name: 'Per jenis (PCS)', rows: [['Jenis barang', 'Jumlah PCS'], ...S.cats.map(([c, q]) => [c, q])] },
    ], b.dataset.sexp);
  });
  if (onItem) root.querySelectorAll('.lk-row[data-sku], .lk-hbar[data-sku]').forEach(el => el.onclick = () => onItem(el.dataset.sku));
}
export const newStockState = () => ({ tab: 'stok', q: '', f: 'semua', sort: 'stok', n: 0, cat: '', p: 'hari', from: '', to: '', mine: false, log: false });
