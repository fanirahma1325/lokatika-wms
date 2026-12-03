// Tanya Lokatika — asisten operator.
// Mode lokal (selalu ada, offline): memahami perintah bahasa Indonesia sehari-hari dan menjawab dari data Lokatika.
// Mode AI (opsional): bila server diberi ANTHROPIC_API_KEY, pertanyaan bebas diteruskan ke Claude
// beserta konteks data yang relevan. Jawaban AI tidak mengubah stok; semua tindakan tetap lewat tombol.
import { view, getState, search, resolveCode, itemOf, contents } from './store.js';
import { slotsOf, parseSlot } from './layout.js';
import { actions } from './advisor.js';
import { esc, fmt, tag, zoneChip } from './ui.js';

const HELP = [
  { k: /scan|pindai|scanner|bluetooth|qr|barcode/, t: 'Memakai scanner Bluetooth', a: 'Pasangkan scanner di Pengaturan iPad → Bluetooth (mode keyboard/HID). Setelah tersambung, cukup pindai kapan saja — tidak perlu menekan tombol atau mengetuk kolom. Lokatika menyesuaikan dengan langkah yang sedang dibuka: di Ambil/Simpan langkah 2 memverifikasi box, di halaman lain membuka barang atau box. Ikon scanner di kanan atas berkedip hijau saat kode terbaca.' },
  { k: /hitung|opname|cycle|selisih/, t: 'Hitung fisik box', a: 'Buka Hitung → pindai label box → isi jumlah fisik tiap SKU → Simpan. Stok sistem menyesuaikan dan selisihnya masuk KPI akurasi. Jadwal: kelas A tiap 7 hari, B tiap 14 hari, C tiap 30 hari.' },
  { k: /pindah|relokasi|geser|tukar/, t: 'Memindah barang ke box lain', a: 'Buka halaman barang → Pindah box → pilih box tujuan (disarankan box kosong terdekat sesuai zona) → Pindahkan. Lalu pindahkan fisiknya. Untuk menukar posisi box, admin memakai Denah & slotting di backoffice.' },
  { k: /simpan|masuk|terima|putaway/, t: 'Menyimpan barang masuk', a: 'Simpan → pindai barcode barang atau cari → lihat box tujuan dan rekomendasinya → pindai label box → isi jumlah + no. surat jalan → Catat penyimpanan.' },
  { k: /ambil|keluar|picking|produksi/, t: 'Mengambil barang', a: 'Ambil → pilih barang → ikuti rute ke box kuning → pindai label box → isi jumlah → Catat pengambilan. Waktu temu tercatat otomatis.' },
  { k: /kode|lokator|arti/, t: 'Membaca kode lokator', a: 'Format [Rak][Bay]-[Tingkat]-[Box]. Contoh F01-1-02 = Rak F, bay 1 (dihitung dari ujung dekat lorong bawah), tingkat 1 (bawah), box ke-2 dari kiri.' },
  { k: /zona|z1|z2|z3|abc|fsn|kenapa|mengapa|dekat pintu|jauh/, t: 'Kenapa barang ditaruh di box itu (zona)', a: 'Z1 = kelas A atau fast-moving (TOR ≥ 3 kali/tahun), ditaruh paling dekat pintu. Z2 = kelas B atau slow-moving. Z3 = masih keluar tapi lambat (TOR < 1/tahun), ±3 SKU per box. Z4 = dead stock, tidak keluar 13 bulan, di box terjauh/atas untuk ditinjau PPIC. Z0 = stok nol/barang baru. Barang yang paling sering keluar mendapat box paling dekat pintu agar jalan ambil paling pendek — hasil analisis ABC-FSN stock movement Sep 2025 – Sep 2026.' },
];

const word = s => s.toLowerCase().normalize('NFKD');
const cleanTerm = s => s.replace(/\b(etiket|barang|nya|dong|ya|tolong|yang|untuk|di|ke|box|rak|kenapa|mengapa|apa|apakah|bagaimana|gimana|disimpan|ditaruh|dekat|jauh|pintu|sih|kok|itu|ini|saya|aku|mau|ingin|kah)\b/g, ' ').replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();

function itemCard(it, extra = '') {
  const v = view(), slot = v.slotOf[it.c];
  return `<a class="ai-card" href="#barang/${it.c}">${tag(slot, 'sm')}<span><b>${esc(it.n)}</b><small>${esc(it.c)} · stok ${fmt(v.stock[it.c])} ${esc(it.u)} ${zoneChip(it.z)}</small>${extra}</span></a>`;
}
const btn = (label, href, primary = false) => `<a class="btn small ${primary ? 'primary' : ''}" href="${href}">${label}</a>`;
const parseQty = s => { const m = s.match(/(\d[\d.]*(?:,\d+)?)\s*(rb|ribu|k)?/); if (!m) return null; let n = Number(m[1].replace(/\./g, '').replace(',', '.')); if (m[2]) n *= 1000; return n; };

// Urutkan ulang: kata yang cocok di awal kata (bukan di tengah angka, mis. 75 ≠ 175) lebih diutamakan.
function findOne(term) {
  const words = term.toUpperCase().split(/\s+/).filter(Boolean);
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const score = it => words.reduce((t, w) => t + (new RegExp(`(^|[^0-9A-Z])${esc(w)}`).test(it.n.toUpperCase()) ? 1 : 0), 0);
  const list = search(term, 12).map((it, i) => ({ it, i, s: score(it) })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.it).slice(0, 6);
  return { list, best: list[0] || null };
}

export function localAnswer(text) {
  const raw = text.trim(), t = word(raw), v = view(), st = getState();
  if (!raw) return null;
  // 1) Kode langsung (hasil scan / ketik kode)
  const code = resolveCode(raw.split(/\s+/).find(w => resolveCode(w).kind !== 'unknown') || raw);
  if (code.kind === 'slot') {
    const list = contents(code.id), p = parseSlot(code.id);
    return { intent: 'box', html: `Box ${tag(code.id, 'sm')} ada di rak <b>${p.rack}</b>, bay <b>${p.bay}</b>, tingkat <b>${p.level}</b>, box ke-<b>${p.box}</b>. ${list.length ? `Isinya ${list.length} SKU:` : 'Box ini kosong.'}${list.map(it => itemCard(it)).join('')}`, buttons: [btn('Hitung box ini', `#hitung/${code.id}`)] };
  }
  if (code.kind === 'item' && !/\s/.test(raw)) { const it = itemOf(code.id); return { intent: 'item', html: itemCard(it), buttons: [btn('Ambil', `#ambil/${it.c}`, true), btn('Simpan', `#simpan/${it.c}`)] }; }
  // 2) Sapaan
  if (/^(halo|hai|hi|hallo|pagi|siang|sore|malam|assalam)/.test(t)) return { intent: 'hello', html: 'Halo! Saya bisa bantu cari lokasi etiket, mulai ambil/simpan, cek box kosong, atau kasih daftar tugas hari ini. Coba ketik <i>"di mana etiket contoh 0001"</i> atau <i>"ambil 500 etiket contoh 0002"</i>.' };
  // 3) Ambil / simpan dengan jumlah
  let m = t.match(/^(ambil|ambilkan|keluarkan|keluar|pakai|picking)\s+(.+)/);
  const m2 = t.match(/^(simpan|masukkan|masuk|terima|taruh|putaway)\s+(.+)/);
  if (m || m2) {
    const kind = m ? 'ambil' : 'simpan', rest = (m || m2)[2], qty = parseQty(rest);
    const term = cleanTerm(rest.replace(/(\d[\d.]*(?:,\d+)?)\s*(rb|ribu|k)?\s*(pcs|lembar|lbr|roll|set|kg|gr|rim)?/, ' '));
    const { list, best } = findOne(term);
    if (!best) return { intent: kind, html: `Barang "<b>${esc(term)}</b>" belum ketemu. Coba kata lain atau pindai barcodenya.` };
    if (qty) sessionStorage.setItem('lokatika-prefill', JSON.stringify({ sku: best.c, qty }));
    return { intent: kind, html: `${kind === 'ambil' ? 'Siap ambil' : 'Siap simpan'} ${qty ? `<b>${fmt(qty)} ${esc(best.u)}</b> ` : ''}${esc(best.n)}. ${kind === 'ambil' ? 'Lokasinya:' : 'Box tujuannya:'}${itemCard(best)}${list.length > 1 ? `<small class="ai-more">Bukan ini? Ada ${list.length - 1} barang mirip — ketik lebih lengkap.</small>` : ''}`, buttons: [btn(kind === 'ambil' ? 'Mulai ambil' : 'Mulai simpan', `#${kind}/${best.c}`, true)] };
  }
  // 4) Box kosong
  if (/box (yang )?kosong|kosong.*box|slot kosong/.test(t)) {
    const empty = slotsOf(st.layout).filter(s => !(st.assign[s.code] || []).length).sort((a, b) => a.dist - b.dist).slice(0, 5);
    return { intent: 'empty', html: empty.length ? `Box kosong terdekat dari pintu: ${empty.map(s => tag(s.code, 'sm')).join(' ')}` : 'Semua box sedang terisi. Minta admin menambah box atau merapikan zona cadangan.' };
  }
  // 5) Tugas / saran hari ini
  if (/tugas|saran|hari ini|kerjaan|to ?do|harus (saya )?(kerjakan|lakukan)|rekomendasi/.test(t)) {
    const a = actions(st, v), parts = [];
    if (a.countDue.length) parts.push(`<b>Hitung ${a.countDue.length} box</b> sesuai jadwal ABC, mulai dari ${a.countDue.slice(0, 3).map(r => tag(r.slot, 'sm')).join(' ')}`);
    if (a.lowStock.length) parts.push(`<b>${a.lowStock.length} barang stok menipis</b> (cakupan &lt; 7 hari) — laporkan ke admin/PPIC`);
    if (a.relocate.length) parts.push(`<b>${a.relocate.length} barang cepat</b> bisa dipindah lebih dekat pintu`);
    if (a.unslotted.length) parts.push(`<b>${a.unslotted.length} barang</b> belum punya box`);
    return { intent: 'tasks', html: parts.length ? `Saran untuk hari ini:<ul>${parts.map(p => `<li>${p}</li>`).join('')}</ul>` : 'Tidak ada tugas mendesak. Mantap!', buttons: a.countDue.length ? [btn('Mulai hitung', `#hitung/${a.countDue[0].slot}`, true)] : [] };
  }
  // 6) Stok menipis
  if (/menipis|hampir habis|habis|kritis|reorder|kurang stok/.test(t)) {
    const low = actions(st, v).lowStock.slice(0, 6);
    return { intent: 'low', html: low.length ? `Barang dengan cakupan stok &lt; 7 hari (dihitung dari rata-rata keluar 13 bulan):${low.map(r => itemCard(r.it, `<small>${r.stock <= 0 ? '<b>Habis</b>' : `cukup ±${fmt(Math.max(0, Math.round(r.cover)))} hari`}</small>`)).join('')}` : 'Tidak ada barang dengan stok menipis.' };
  }
  // 7) Stok barang
  m = t.match(/^(stok|sisa|berapa( stok)?|jumlah)\s+(.+)/);
  if (m) { const { best } = findOne(cleanTerm(m[3])); if (best) return { intent: 'stock', html: `Stok sistem ${esc(best.n)}: <b>${fmt(v.stock[best.c])} ${esc(best.u)}</b>.${itemCard(best)}` }; }
  // 8) Cara / bantuan
  if (/cara|gimana|bagaimana|bantuan|help|tolong jelaskan|arti|maksud|kenapa|mengapa/.test(t)) {
    let h = HELP.filter(h => h.k.test(t)); const hits = findOne(cleanTerm(t)).list.slice(0, 3);
    if (/kenapa|mengapa/.test(t)) h = h.sort((a, b) => (b.t.startsWith('Kenapa') ? 1 : 0) - (a.t.startsWith('Kenapa') ? 1 : 0));
    if (h.length) return { intent: 'help', html: h.slice(0, 2).map(x => `<b>${x.t}</b><br>${x.a}`).join('<br><br>') + (hits.length ? `<br><br>Barang terkait:${hits.map(it => itemCard(it)).join('')}` : '') };
  }
  // 9) Di mana / cari
  m = t.match(/^(di ?mana|dimana|lokasi|letak|cari|carikan|temukan|where)\s+(.+)/);
  const term = cleanTerm(m ? m[2] : t);
  const list = term.length >= 2 ? findOne(term).list.slice(0, 5) : [];
  if (list.length) return { intent: 'where', html: `${m ? 'Ketemu' : 'Mungkin maksudmu'}:${list.map(it => itemCard(it)).join('')}`, buttons: [btn('Ambil yang pertama', `#ambil/${list[0].c}`, true)] };
  return { intent: 'unknown', html: 'Belum paham maksudnya. Coba: <i>"di mana …"</i>, <i>"ambil 500 …"</i>, <i>"box kosong"</i>, <i>"tugas hari ini"</i>, atau <i>"cara pakai scanner"</i>.' };
}

// ---------- AI (opsional, lewat server) ----------
let aiInfo = null;
export async function aiStatus() {
  if (aiInfo) return aiInfo;
  try { aiInfo = await (await fetch('api/ai', { cache: 'no-store' })).json(); } catch { aiInfo = { enabled: false }; }
  return aiInfo;
}

function contextFor(question) {
  const v = view(), st = getState(), a = actions(st, v);
  const hits = search(cleanTerm(word(question)), 8).map(it => `- ${it.n} | kode ${it.c} | box ${v.slotOf[it.c] || 'belum ada'} | stok ${fmt(v.stock[it.c])} ${it.u} | zona ${it.z} | ABC ${it.abc || '-'} FSN ${it.fsn || '-'}`);
  return [
    'Data gudang (hanya pakai data ini, jangan mengarang):',
    hits.length ? 'Barang terkait:\n' + hits.join('\n') : 'Barang terkait: tidak ditemukan untuk kata kunci pertanyaan.',
    `Ringkasan: ${v.items.length} SKU, ${a.countDue.length} box jatuh tempo hitung, ${a.lowStock.length} barang stok menipis, ${a.relocate.length} barang cepat bisa didekatkan ke pintu.`,
    'Panduan singkat:\n' + HELP.map(h => `- ${h.t}: ${h.a}`).join('\n'),
  ].join('\n\n');
}

export async function aiAnswer(question, history = []) {
  const r = await fetch('api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, context: contextFor(question), history: history.slice(-6) }) });
  const j = await r.json();
  if (!r.ok) throw Error(j.error || 'AI tidak menjawab');
  return j.answer;
}

export const shouldUseAI = (intent, text) => intent === 'unknown' || /kenapa|mengapa|jelaskan|apa bedanya|sebaiknya|saran(kan)?|bagaimana kalau|gimana kalau/.test(word(text));
export const SUGGESTIONS = ['Di mana etiket contoh 0001?', 'Ambil 500 SKU-0001', 'Box kosong dekat pintu', 'Tugas hari ini', 'Stok yang menipis', 'Cara pakai scanner'];
