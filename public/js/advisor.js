// Rekomendasi penyimpanan & tindakan harian (aturan Teknik Industri, tanpa angka rekaan).
// Dipakai iPad (saat simpan, "Saran hari ini") dan backoffice (halaman Rekomendasi).
import { slotsOf, parseSlot, pad } from './layout.js';
import { slotZone, dedicated, needsSlot, reslotHot, skuIndex } from './slotting.js';

const DAY = 864e5;
// Hitung siklus berbasis ABC: A tiap 7 hari, B tiap 14 hari, C tiap 30 hari (kebijakan awal, bisa diubah).
export const CYCLE_DAYS = { A: 7, B: 14, C: 30 };
const family = n => String(n || '').toUpperCase().replace(/^(ST|SRINK|DOOS)[ .]+/, '').split(/[ .\/]+/).filter(Boolean).slice(0, 2).join(' ');

function slotTable(state, items) {
  const slots = slotsOf(state.layout), byCode = new Map(items.map(i => [i.c, i]));
  const hot = c => (state.assign[c] || []).some(s => byCode.get(s) && dedicated(slotZone(byCode.get(s))));
  const z3Boxes = slots.filter(s => (state.assign[s.code] || []).length && !hot(s.code));
  const z3Sku = z3Boxes.reduce((t, s) => t + (state.assign[s.code] || []).length, 0);
  const perBox = Math.max(1, Math.ceil(z3Sku / Math.max(1, z3Boxes.length)));
  const rank = new Map([...slots].sort((a, b) => a.dist - b.dist).map((s, i) => [s.code, i + 1]));
  return { slots, byCode, hot, perBox, rank };
}

const bayKey = code => { const p = parseSlot(code); return p ? p.rack + pad(p.bay) : ''; };

// Rekomendasi box untuk menyimpan satu SKU: box tetap (bila ada) + maksimal 3 alternatif beserta alasannya.
export function recommendSlots(item, state, view, limit = 3) {
  const { slots, byCode, hot, perBox, rank } = slotTable(state, view.items);
  const z = slotZone(item) === 'Z0' ? 'Z3' : slotZone(item), current = view.slotOf[item.c];
  const bayZone = {};
  for (const [code, list] of Object.entries(state.assign)) for (const c of list) { const it = byCode.get(c); if (it) { const k = bayKey(code), zz = slotZone(it); if (!bayZone[k] || zz < bayZone[k]) bayZone[k] = zz; } }
  const fam = family(item.n);
  const options = [];
  for (const s of slots) {
    if (s.code === current) continue;
    const list = state.assign[s.code] || [], why = [];
    let score = s.dist;
    if (dedicated(z)) {
      if (list.length) continue;
      why.push('Box kosong');
      if (bayZone[bayKey(s.code)] === z) { score -= 40; why.push(`Satu bay dengan barang ${z}`); }
      if (s.level === 1) why.push('Tingkat bawah, mudah dijangkau');
    } else {
      if (hot(s.code) || list.length >= perBox) continue;
      const mates = list.map(c => byCode.get(c)).filter(Boolean);
      // Z3: utamakan box berisi keluarga produk sama, lalu jenis sama, lalu box longgar di area jauh
      score = list.length * 10 - s.dist * 0.1;
      if (fam && mates.some(m => family(m.n) === fam)) { score -= 1000; why.push(`Satu keluarga produk (${fam.toLowerCase()})`); }
      else if (mates.some(m => m.cat === item.cat)) { score -= 400; why.push(`Sejenis: ${item.cat}`); }
      why.push(list.length ? `Terisi ${list.length}/${perBox} SKU` : 'Box kosong di area cadangan');
    }
    why.push(`Peringkat jarak ${rank.get(s.code)} dari ${slots.length}`);
    options.push({ code: s.code, score, dist: s.dist, why });
  }
  options.sort((a, b) => a.score - b.score);
  const out = [];
  if (current) out.push({ code: current, fixed: true, dist: slots.find(s => s.code === current)?.dist, why: [`Box tetap hasil slotting ${slotZone(item)}`, `Peringkat jarak ${rank.get(current)} dari ${slots.length}`] });
  return out.concat(options.slice(0, limit));
}

// Daftar tindakan yang disarankan untuk hari ini.
export function actions(state, view, now = Date.now()) {
  const items = view.items, { slots, byCode, perBox } = slotTable(state, items);
  const dist = Object.fromEntries(slots.map(s => [s.code, s.dist]));
  // 1) Barang cepat yang belum di box terdekat
  const ideal = skuIndex(reslotHot(items, state.layout, state.assign).assign);
  const relocate = items.filter(i => dedicated(slotZone(i)) && view.slotOf[i.c] && ideal[i.c] && ideal[i.c] !== view.slotOf[i.c] && dist[ideal[i.c]] < dist[view.slotOf[i.c]] * 0.85)
    .map(i => ({ it: i, from: view.slotOf[i.c], to: ideal[i.c], gain: 1 - dist[ideal[i.c]] / dist[view.slotOf[i.c]] }))
    .sort((a, b) => b.gain - a.gain);
  // 2) Barang yang perlu box tetapi belum punya
  const unslotted = items.filter(i => needsSlot(i) && !view.slotOf[i.c]);
  // 3) Hitung siklus jatuh tempo (ABC), dikelompokkan per box agar sekali jalan
  const lastCount = {};
  for (const t of state.tx) if (t.type === 'count' && !lastCount[t.sku]) lastCount[t.sku] = new Date(t.at).getTime();
  const due = items.filter(i => view.slotOf[i.c] && (i.x > 0 || dedicated(slotZone(i))) && CYCLE_DAYS[i.abc])
    .map(i => ({ it: i, last: lastCount[i.c] || 0, days: CYCLE_DAYS[i.abc] }))
    .filter(r => now - r.last > r.days * DAY);
  const byBox = {};
  for (const r of due) (byBox[view.slotOf[r.it.c]] ||= []).push(r);
  const countDue = Object.entries(byBox).map(([slot, list]) => ({ slot, list, cls: list.map(r => r.it.abc).sort()[0], dist: dist[slot] }))
    .sort((a, b) => a.cls.localeCompare(b.cls) || a.dist - b.dist);
  // 4) Stok menipis: cakupan = stok sistem ÷ laju keluar harian September
  const lowStock = items.filter(i => i.xd > 0).map(i => ({ it: i, stock: view.stock[i.c], cover: view.stock[i.c] / i.xd }))
    .filter(r => r.cover < 7).sort((a, b) => a.cover - b.cover);
  // 5) Box cadangan terlalu padat
  const crowded = Object.entries(state.assign).filter(([, l]) => l.length > perBox + 1).map(([slot, l]) => ({ slot, n: l.length }));
  // 6) Non-moving terbesar untuk ditinjau bersama PPIC (bukan otomatis dibuang)
  const review = items.filter(i => i.z === 'Z4' && i.u === 'PCS').sort((a, b) => view.stock[b.c] - view.stock[a.c]).slice(0, 15);
  // 7) Kondisi barang dari hitung terakhir (R3: debu, basah, rusak)
  const damaged = conditionIssues(state, view);
  // 8) SKU di box segmen rawan bocor
  const leak = new Set(slots.filter(s => s.leak).map(s => s.code));
  const wet = items.filter(i => leak.has(view.slotOf[i.c])).map(i => ({ it: i, slot: view.slotOf[i.c] }));
  return { relocate, unslotted, countDue, lowStock, crowded, review, damaged, wet, perBox };
}

// ---------- R1: cek sebelum pesan ----------
// Cakupan = stok sistem ÷ laju keluar harian (13 bulan). Batas bisa diubah di Pengaturan.
export const ORDER_DEFAULT = { reorderDays: 30, overDays: 180 };
export function orderCheck(it, stock, settings = {}) {
  const reorder = Number(settings.reorderDays) || ORDER_DEFAULT.reorderDays, over = Number(settings.overDays) || ORDER_DEFAULT.overDays;
  const rate = it.xd || 0, cover = rate > 0 ? stock / rate : null;
  if (!rate && stock > 0) return { verdict: 'jangan', cover, label: 'Jangan pesan', why: `Tidak ada pengeluaran 13 bulan, stok masih ${stock.toLocaleString('id-ID')} ${it.u}. Bahas dengan PPIC sebelum pesan.` };
  if (!rate) return { verdict: 'tinjau', cover, label: 'Tanpa riwayat', why: 'Belum ada pengeluaran dan stok nol — pesan hanya bila ada rencana produksi.' };
  if (cover > over) return { verdict: 'jangan', cover, label: 'Jangan pesan', why: `Stok cukup ±${Math.round(cover)} hari (> ${over} hari). Pesanan baru menambah penumpukan.` };
  if (cover < reorder) return { verdict: 'pesan', cover, label: 'Perlu pesan', why: `Stok cukup ±${Math.round(cover)} hari (< ${reorder} hari) pada laju keluar rata-rata 13 bulan.` };
  return { verdict: 'pantau', cover, label: 'Belum perlu', why: `Stok cukup ±${Math.round(cover)} hari. Cek lagi saat di bawah ${reorder} hari.` };
}
export function orderLists(view, settings = {}) {
  const rows = view.items.filter(i => i.active !== false).map(i => ({ it: i, stock: view.stock[i.c], ...orderCheck(i, view.stock[i.c], settings) }));
  const over = rows.filter(r => r.verdict === 'jangan' && r.stock > 0).sort((a, b) => (b.cover ?? 1e9) - (a.cover ?? 1e9) || b.stock - a.stock);
  const need = rows.filter(r => r.verdict === 'pesan').sort((a, b) => a.cover - b.cover);
  return { over, need, rows };
}

// ---------- R3: kondisi barang ----------
export const CONDITIONS = { ok: 'Baik', debu: 'Berdebu', basah: 'Basah / lembap', rusak: 'Rusak / sobek' };
export function conditionIssues(state, view) {
  const last = {};
  for (const t of state.tx) if (t.type === 'count' && t.cond && !last[t.sku]) last[t.sku] = t;   // tx terbaru di depan
  return Object.values(last).filter(t => t.cond !== 'ok').map(t => ({ it: view.byCode.get(t.sku), t, slot: t.slot || view.slotOf[t.sku] })).filter(r => r.it)
    .sort((a, b) => (a.t.cond === 'rusak' ? 0 : a.t.cond === 'basah' ? 1 : 2) - (b.t.cond === 'rusak' ? 0 : b.t.cond === 'basah' ? 1 : 2));
}
