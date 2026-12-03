// Class-based storage dari ABC kuantitas + FSN(D) stock movement 1 Sep 2025 – 30 Sep 2026.
// Z1 (A atau F) & Z2 (B atau S): 1 SKU per box, paling dekat pintu.
// Z3 (N: masih keluar, TOR < 1/tahun): box menengah, ±2 SKU per box, dikelompokkan per jenis & nama.
// Z4 (D: tidak keluar 13 bulan, masih bersaldo): box terjauh / tingkat atas, beberapa SKU per box — tinjau dengan PPIC.
// Z0 (saldo nol tanpa pengeluaran / barang baru): belum diberi box.
import { slotsOf } from './layout.js';

export const ZONES = {
  Z1: { name: 'Zona 1 · akses utama', short: 'Z1', rule: 'Kelas A atau Fast-moving (TOR ≥ 3/tahun)' },
  Z2: { name: 'Zona 2 · akses reguler', short: 'Z2', rule: 'Kelas B atau Slow-moving (TOR 1–3/tahun)' },
  Z3: { name: 'Zona 3 · lambat', short: 'Z3', rule: 'Masih keluar, TOR < 1 kali/tahun' },
  Z4: { name: 'Zona 4 · tinjauan', short: 'Z4', rule: 'Tidak keluar 13 bulan (dead stock), masih bersaldo' },
  Z0: { name: 'Belum perlu box', short: 'Z0', rule: 'Saldo nol tanpa pengeluaran / barang baru' },
};
export const dedicated = z => z === 'Z1' || z === 'Z2';
// Zona untuk penempatan. Z0 yang masih punya pengeluaran (data lama) tetap diberi box dekat pintu: A/F → Z1, lainnya → Z2.
// Barang baru tanpa pergerakan tetap Z0.
export const slotZone = it => it.z === 'Z0' && it.x > 0 ? ((it.abc === 'A' || it.fsn === 'F') ? 'Z1' : 'Z2') : it.z;
export const needsSlot = it => slotZone(it) !== 'Z0' && it.active !== false;

// Prioritas dalam zona: perputaran (TOR) tertinggi = paling sering diambil → box terdekat.
// Box di segmen rawan bocor/atap dipakai paling akhir (risiko R3: barang rusak karena air).
export const byDist = (a, b) => (a.leak - b.leak) || (a.dist - b.dist);

const prio = (a, b) => ((b.tor || 0) - (a.tor || 0)) || (b.sh - a.sh) || a.n.localeCompare(b.n);
const family = (a, b) => a.cat.localeCompare(b.cat) || a.n.localeCompare(b.n);

export function autoSlot(items, layout) {
  return autoSlotOn(items, slotsOf(layout));
}

// Rak "rumah" dari data lapangan: daftar yang ditempel di rak (rt) → Pengelompokkan Rak Excel (gr) → Aktual Mapping (ar).
const single = v => /^\d+$/.test(String(v || '').trim()) ? +v : null;
export function homeOf(it) {
  if (it.rt) return { rack: it.rt, src: 'tempel', order: it.ro ?? 999 };
  if (it.gr && /^[A-Z]$/.test(it.gr)) return { rack: it.gr, src: 'excel', order: 999 };
  if (it.ar && /^[A-Z]$/.test(it.ar)) return { rack: it.ar, src: 'aktual', order: 999, bay: single(it.ao), level: single(it.al) };
  return null;
}

// Slotting "ikuti data rak": SKU yang punya rak rumah ditempatkan di rak itu (Z1–Z2 di box rak itu yang
// paling dekat pintu; lainnya di box terjauh rak itu, urut nomor daftar; Aktual Mapping dipakai sampai tingkat bay bila jelas).
// SKU lain mengikuti class-based ABC-FSN pada box sisa. Barang tempel bersaldo nol tetap diberi box (tempat tetapnya).
export function slotByRack(items, layout) {
  const slots = slotsOf(layout), assign = {}, overflow = [], used = new Set();
  const byRack = {};
  for (const s of slots) (byRack[s.rack] ||= []).push(s);
  const homed = {};
  for (const it of items) {
    const h = homeOf(it);
    if (!h || !byRack[h.rack] || (!needsSlot(it) && !it.rt)) continue;
    (homed[h.rack] ||= []).push({ it, h });
  }
  for (const [rack, list] of Object.entries(homed)) {
    const pool = byRack[rack].slice(), near = [...pool].sort(byDist);
    const take = s => { used.add(s.code); pool.splice(pool.indexOf(s), 1); near.splice(near.indexOf(s), 1); return s; };
    const hot = list.filter(x => dedicated(slotZone(x.it))).sort((a, b) => prio(a.it, b.it));
    const rest = list.filter(x => !dedicated(slotZone(x.it))).sort((a, b) => a.h.order - b.h.order || family(a.it, b.it));
    // 1) Aktual Mapping dengan bay & tingkat jelas
    for (const x of [...hot, ...rest].filter(x => x.h.bay)) {
      const s = pool.find(s => s.bay === x.h.bay && (!x.h.level || s.level === x.h.level)) || pool.find(s => s.bay === x.h.bay);
      if (s) { assign[take(s).code] = [x.it.c]; x.done = true; }
    }
    for (const x of hot) if (!x.done && near.length) { assign[take(near[0]).code] = [x.it.c]; x.done = true; }
    const left = rest.filter(x => !x.done);
    const per = Math.max(1, Math.ceil(left.length / Math.max(1, pool.length)));
    // box terjauh dari pintu di rak itu (box dekat disisakan untuk barang cepat), lalu diurut kode agar sesuai nomor daftar
    const far = new Set([...pool].sort((a, b) => (a.leak - b.leak) || (b.dist - a.dist)).slice(0, Math.ceil(left.length / per)).map(s => s.code));
    const boxes = pool.filter(s => far.has(s.code));
    left.forEach((x, i) => { const s = boxes[Math.floor(i / per)]; if (s) { used.add(s.code); (assign[s.code] ||= []).push(x.it.c); } else overflow.push(x.it.c); });
  }
  // 2) Sisanya: class-based pada box yang belum dipakai
  const done = new Set(Object.values(assign).flat());
  const freeSlots = slots.filter(s => !used.has(s.code));
  const other = autoSlotOn(items.filter(i => !done.has(i.c)), freeSlots);
  Object.assign(assign, other.assign);
  return { assign, overflow: overflow.concat(other.overflow), perBox: other.perBox };
}

function autoSlotOn(items, slotList) {
  const slots = [...slotList].sort(byDist), assign = {}, overflow = [];
  const want = items.filter(needsSlot);
  const hot = ['Z1', 'Z2'].flatMap(z => want.filter(i => slotZone(i) === z).sort(prio));
  const z3 = want.filter(i => slotZone(i) === 'Z3').sort(family), z4 = want.filter(i => !dedicated(slotZone(i)) && slotZone(i) !== 'Z3').sort(family);
  let p = 0;
  for (const it of hot) { if (p < slots.length) assign[slots[p++].code] = [it.c]; else overflow.push(it.c); }
  const restAll = slots.slice(p), cold = z3.length + z4.length, dry = restAll.filter(s => !s.leak);
  const rest = dry.length * 8 >= cold ? dry : restAll;   // hindari segmen rawan bocor selama box kering cukup (maks 8 SKU/box)
  const per = rest.length ? Math.ceil(cold / rest.length) : 0;
  // Z3 masih bergerak → lebih longgar (setengah kepadatan rata-rata) dan lebih dekat; Z4 mengisi box sisa terjauh.
  const per3 = Math.max(1, Math.ceil(per / 2)), b3 = Math.min(rest.length, Math.ceil(z3.length / per3));
  const r3 = rest.slice(0, b3), r4 = rest.slice(b3), per4 = r4.length ? Math.ceil(z4.length / r4.length) : 0;
  const put = (list, pool, n) => list.forEach((it, i) => { const s = pool[Math.floor(i / Math.max(1, n))]; if (s) (assign[s.code] ||= []).push(it.c); else overflow.push(it.c); });
  put(z3, r3, per3); put(z4, r4.length ? r4 : r3, r4.length ? per4 : per3);
  return { assign, overflow, perBox: Math.max(per3, per4) };
}

// Saran penempatan untuk SKU ber-rak rumah: Z1–Z2 yang rumahnya jauh → usul box dekat pintu (dengan % hemat jarak);
// Z3/Z0 yang menempati box paling dekat pintu → usul geser ke ujung rak agar box dekat untuk barang cepat.
export function rackAdvice(items, layout, assign) {
  const slots = slotsOf(layout), dist = Object.fromEntries(slots.map(s => [s.code, s.dist])), idx = skuIndex(assign);
  const sorted = [...slots].sort(byDist), rank = Object.fromEntries(sorted.map((s, i) => [s.code, i]));
  const ideal = skuIndex(reslotHot(items, layout, assign).assign), n = slots.length, out = [], leakSet = new Set(slots.filter(s => s.leak).map(s => s.code));
  for (const it of items) {
    const h = homeOf(it), cur = idx[it.c];
    if (!h) continue;
    const z = slotZone(it);
    const r = { it, home: h, cur, zone: z, rec: 'Tetap di rak ' + h.rack, to: null, gain: 0, kind: 'tetap' };
    if (cur && leakSet.has(cur)) { r.kind = 'bocor'; r.rec = `Box ${cur} di segmen rawan bocor — pindahkan ke rak kering ${h.rack} atau zona lain`; }
    else if (!cur && !needsSlot(it) && !it.rt) r.rec = `Saldo nol — tidak perlu box; saat barang datang simpan di rak ${h.rack}`;
    else if (!cur) { r.rec = 'Belum punya box — jalankan "Ikuti data rak"'; r.kind = 'belum'; }
    else if (dedicated(z) && ideal[it.c] && dist[ideal[it.c]] < dist[cur] * 0.85) {
      r.to = ideal[it.c]; r.gain = 1 - dist[r.to] / dist[cur]; r.kind = 'dekatkan';
      r.rec = `Barang ${z} (TOR ${(it.tor || 0).toFixed(2)}): pindah ke ${r.to}, jarak −${Math.round(r.gain * 100)}%`;
    } else if (!dedicated(z) && rank[cur] < n * 0.15) {
      r.kind = 'jauhkan'; r.rec = `Barang ${z === 'Z0' ? 'saldo nol' : z === 'Z4' ? 'dead stock (Z4)' : 'lambat (Z3)'} di box ${Math.round(rank[cur] / n * 100)}% terdekat — geser ke ujung rak ${h.rack} atau zona cadangan`;
    } else if (dedicated(z)) r.rec = `Barang ${z}, sudah di box yang cukup dekat`;
    out.push(r);
  }
  return out;
}

// Slotting ulang yang stabil: hanya Z1–Z2 yang ditata ulang ke box terdekat.
// SKU Z3 tetap di box-nya, kecuali box itu dibutuhkan Z1–Z2 — baru dipindah ke box cadangan yang paling longgar.
export function reslotHot(items, layout, assign) {
  const slots = slotsOf(layout).sort(byDist);
  const hot = ['Z1', 'Z2'].flatMap(z => items.filter(i => needsSlot(i) && slotZone(i) === z).sort(prio));
  const hotSet = new Set(hot.map(i => i.c)), next = {}, target = new Set();
  hot.forEach((it, k) => { if (slots[k]) { next[slots[k].code] = [it.c]; target.add(slots[k].code); } });
  const displaced = [];
  for (const [slot, list] of Object.entries(assign)) {
    const keep = list.filter(c => !hotSet.has(c));
    if (!keep.length) continue;
    if (target.has(slot)) displaced.push(...keep); else (next[slot] ||= []).push(...keep);
  }
  const placed = fillMissing(items, layout, next);
  return { assign: placed.assign, overflow: [], perBox: null, displaced: displaced.length };
}

// Lengkapi SKU yang belum punya box tanpa memindahkan yang sudah ada.
export function fillMissing(items, layout, assign) {
  const next = structuredClone(assign), have = skuIndex(next), zoneOf = Object.fromEntries(items.map(i => [i.c, slotZone(i)]));
  const slots = slotsOf(layout), valid = new Set(slots.map(s => s.code));
  for (const k of Object.keys(next)) if (!valid.has(k)) delete next[k];
  const missing = items.filter(i => needsSlot(i) && !have[i.c]);
  const near = [...slots].sort(byDist), placed = [];
  const isHot = code => (next[code] || []).some(c => dedicated(zoneOf[c]));
  for (const it of missing.filter(i => dedicated(slotZone(i))).sort(prio)) {
    const s = near.find(s => !(next[s.code] || []).length);
    if (!s) break; next[s.code] = [it.c]; placed.push(it.c);
  }
  for (const it of missing.filter(i => !dedicated(slotZone(i))).sort(family)) {
    const cold = near.filter(s => !isHot(s.code)), dryPool = cold.filter(s => !s.leak), pool = dryPool.length ? dryPool : cold;
    if (!pool.length) break;
    const s = pool.reduce((m, s) => ((next[s.code] || []).length < (next[m.code] || []).length || ((next[s.code] || []).length === (next[m.code] || []).length && s.dist > m.dist)) ? s : m);
    (next[s.code] ||= []).push(it.c); placed.push(it.c);
  }
  return { assign: next, placed };
}

export function skuIndex(assign) {
  const m = {};
  for (const [slot, list] of Object.entries(assign)) for (const c of list) m[c] = slot;
  return m;
}

// KPI jarak: rata-rata jarak pintu → box untuk SKU yang keluar pada September.
// Pembanding: penyimpanan acak (harapan jarak = rata-rata seluruh box).
export function travelKpi(items, layout, assign) {
  const slots = slotsOf(layout), dist = Object.fromEntries(slots.map(s => [s.code, s.dist])), idx = skuIndex(assign);
  const moving = items.filter(i => i.x > 0 && idx[i.c]);
  const avg = moving.length ? moving.reduce((t, i) => t + dist[idx[i.c]], 0) / moving.length : 0;
  const random = slots.reduce((t, s) => t + s.dist, 0) / (slots.length || 1);
  return { avg, random, cut: random ? 1 - avg / random : 0, n: moving.length };
}
