// Contoh barang etiket: ilustrasi per jenis kemasan (gambar generik buatan sendiri, bukan desain produk asli)
// dan katalog contoh dari data stock movement. Dipakai beranda iPad, halaman katalog, dan kartu barang.
export const CATS = [
  { key: 'Etiket / stiker', slug: 'stiker', short: 'Etiket & stiker', desc: 'Label depan/belakang botol, pot, tube, barcode (ST., ST.BC, ST.POT).', g: ['#f6c7d4', '#e9879f'] },
  { key: 'Doos / karton', slug: 'doos', short: 'Doos / karton', desc: 'Kotak lipat produk & inner box (DOOS.).', g: ['#efdcaa', '#c99a2e'] },
  { key: 'Shrink / segel', slug: 'segel', short: 'Shrink & segel', desc: 'Shrink sleeve, segel tutup, capseal (SRINK, SEGEL).', g: ['#bfe3d4', '#3c8a6e'] },
  { key: 'Brosur / kertas', slug: 'brosur', short: 'Brosur & amplop', desc: 'Brosur, amplop teh/kapsul, kertas kaca (BROSUR, AMPLOP, KERTAS).', g: ['#d9e6f5', '#7a9cc9'] },
  { key: 'Tag / hanger', slug: 'tag', short: 'Tag & hanger', desc: 'Tag gantung & hanger produk (TAG, HANGER, NECKTAG).', g: ['#e7d6f2', '#a07cc4'] },
  { key: 'Kemasan lain', slug: 'lain', short: 'Kemasan lain', desc: 'Strip, klip, mika, plastik, pouch, filter.', g: ['#e3e8e5', '#7f948b'] },
];
export const catOf = it => CATS.find(c => c.key === it.cat) || CATS[CATS.length - 1];
export const catBySlug = s => CATS.find(c => c.slug === s);

// Ilustrasi garis sederhana per jenis (viewBox 64×64), warna mengikuti gradasi jenis.
const ART = {
  stiker: '<rect x="12" y="10" width="40" height="44" rx="6" fill="#fff"/><rect x="18" y="17" width="28" height="20" rx="4" fill="url(#g)"/><path d="M18 42h22M18 47h14" stroke="#7a5560" stroke-width="2.5" stroke-linecap="round"/><path d="M52 40 40 54h8a4 4 0 0 0 4-4z" fill="#f1dbe2"/>',
  doos: '<path d="M32 8 54 19v26L32 56 10 45V19z" fill="#fff"/><path d="M32 30 54 19M32 30 10 19M32 30v26" stroke="#8a6a22" stroke-width="2.2"/><path d="M32 30 54 19v26L32 56z" fill="url(#g)" opacity=".85"/><path d="M21 14.5 43 25.5" stroke="#8a6a22" stroke-width="2.2"/>',
  segel: '<path d="M26 8h12v6l4 6v32a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4V20l4-6z" fill="#fff"/><rect x="22" y="26" width="20" height="16" fill="url(#g)"/><path d="M22 26h20M22 42h20" stroke="#24594a" stroke-width="2" stroke-dasharray="3 2"/><rect x="25" y="5" width="14" height="5" rx="1.5" fill="#24594a"/>',
  brosur: '<path d="M10 16 32 12l22 4v34l-22-4-22 4z" fill="#fff"/><path d="M32 12v34" stroke="#4b6b96" stroke-width="2"/><path d="M15 23h12M15 29h12M15 35h9M37 23h12" stroke="#4b6b96" stroke-width="2.2" stroke-linecap="round"/><rect x="37" y="28" width="12" height="12" rx="2" fill="url(#g)"/>',
  tag: '<path d="M14 22 30 8h20v20L34 44z" fill="#fff" transform="rotate(8 32 32)"/><circle cx="42" cy="18" r="3.5" fill="#6b4f8a"/><path d="M42 18c6-8 12-6 14-2" stroke="#6b4f8a" stroke-width="2" fill="none"/><path d="M20 30 32 18" stroke="url(#g)" stroke-width="7" stroke-linecap="round"/>',
  lain: '<rect x="10" y="18" width="44" height="28" rx="6" fill="#fff"/><circle cx="21" cy="32" r="6" fill="url(#g)"/><circle cx="32" cy="32" r="6" fill="url(#g)"/><circle cx="43" cy="32" r="6" fill="url(#g)"/><path d="M26.5 18v28M37.5 18v28" stroke="#5c6f67" stroke-width="1.5" stroke-dasharray="3 2"/>',
};
let uid = 0;
export function thumb(cat, size = 56) {
  const c = typeof cat === 'string' ? (catBySlug(cat) || CATS.find(x => x.key === cat) || CATS[5]) : cat, id = 'eg' + (++uid);
  return `<svg class="et-thumb" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.g[0]}"/><stop offset="1" stop-color="${c.g[1]}"/></linearGradient></defs>${ART[c.slug].replaceAll('url(#g)', `url(#${id})`)}</svg>`;
}
export const tileBg = c => `background:linear-gradient(145deg, ${c.g[0]}, ${c.g[1]})`;

// Contoh per jenis: SKU paling sering keluar (Z1→Z2→Z3), lalu dead stock terbesar.
export function examples(items, cat, n = 3) {
  const rank = { Z1: 0, Z2: 1, Z3: 2, Z4: 3, Z0: 4 };
  return items.filter(i => i.cat === cat.key).sort((a, b) => rank[a.z] - rank[b.z] || (b.tor || 0) - (a.tor || 0) || b.k - a.k).slice(0, n);
}
