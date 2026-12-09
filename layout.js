// Denah default Gudang E-Tiket (koordinat mengikuti layout-sumber.png, 1064 x 1800).
// Setiap rak dipecah menjadi segmen sesuai blok pada denah. Bay bernomor naik dari bawah ke atas.
export const PLAN = { w: 1064, h: 1800 };

const seg = (id, rack, from, to, x, y, w, h) => ({ id, rack, from, to, x, y, w, h, levels: 2, boxes: 6 });

export function defaultLayout() {
  return {
    dock: { x: 655, y: 1068, label: 'Pintu receiving / delivery Gudang Etiket' },
    segments: [
      seg('A', 'A', 1, 11, 62, 95, 54, 1225),
      seg('B3', 'B', 8, 10, 214, 95, 54, 365), seg('B2', 'B', 4, 7, 214, 537, 54, 493), seg('B1', 'B', 1, 3, 214, 1093, 54, 372),
      seg('C3', 'C', 8, 10, 318, 95, 54, 365), seg('C2', 'C', 4, 7, 318, 537, 54, 493), seg('C1', 'C', 1, 3, 318, 1093, 54, 372),
      seg('D2', 'D', 5, 5, 454, 95, 54, 118), seg('D1', 'D', 1, 4, 454, 537, 54, 493),
      seg('E2', 'E', 5, 7, 557, 95, 54, 365), seg('E1', 'E', 1, 4, 557, 537, 54, 493),
      seg('F2', 'F', 5, 6, 698, 95, 54, 365), seg('F1', 'F', 1, 4, 698, 537, 54, 493),
      seg('G3', 'G', 8, 10, 802, 95, 54, 365), seg('G2', 'G', 5, 7, 802, 537, 54, 493), seg('G1', 'G', 1, 4, 806, 1090, 54, 630),
      seg('H', 'H', 1, 12, 950, 95, 54, 1625),
    ],
    rooms: [
      { x: 460, y: 1092, w: 315, h: 660, label: 'Receiving / delivery\nGudang Etiket' },
      { x: 120, y: 1475, w: 340, h: 277, label: 'Receiving / delivery\nGudang bahan baku' },
      { x: 460, y: 1235, w: 72, h: 92, label: 'Reject' },
    ],
  };
}

export const pad = n => String(n).padStart(2, '0');
export const slotCode = (rack, bay, level, box) => `${rack}${pad(bay)}-${level}-${pad(box)}`;
export const parseSlot = c => {
  const m = /^([A-Z])(\d{2})-(\d)-(\d{2})$/.exec(String(c || '').trim().toUpperCase());
  return m ? { rack: m[1], bay: +m[2], level: +m[3], box: +m[4], code: m[0] } : null;
};

// Pusat bay (koordinat denah). Bay "from" berada di ujung bawah segmen.
export function bayRect(s, bay) {
  const n = s.to - s.from + 1, i = bay - s.from;
  const portrait = s.h >= s.w;
  if (portrait) { const bh = s.h / n; return { x: s.x, y: s.y + s.h - (i + 1) * bh, w: s.w, h: bh }; }
  const bw = s.w / n; return { x: s.x + i * bw, y: s.y, w: bw, h: s.h };
}

// Jarak relatif (satuan denah) dari pintu ke bay: rute siku lewat lorong + penalti tingkat.
export function travel(layout, s, bay, level = 1) {
  const r = bayRect(s, bay), cx = r.x + r.w / 2, cy = r.y + r.h / 2, d = layout.dock;
  const aisleX = cx < d.x ? r.x + r.w + 18 : r.x - 18; // lorong di sisi rak yang menghadap pintu
  return Math.abs(d.x - aisleX) + Math.abs(d.y - cy) + Math.abs(aisleX - cx) + (level - 1) * 30;
}

export function routePoints(layout, s, bay) {
  const r = bayRect(s, bay), cx = r.x + r.w / 2, cy = r.y + r.h / 2, d = layout.dock;
  const ax = cx < d.x ? r.x + r.w + 18 : r.x - 18;
  return [[d.x, d.y], [d.x, Math.min(d.y, 1060)], [ax, Math.min(d.y, 1060)], [ax, cy], [cx, cy]];
}

export function slotsOf(layout) {
  const out = [];
  for (const s of layout.segments)
    for (let b = s.from; b <= s.to; b++)
      for (let l = 1; l <= s.levels; l++)
        for (let k = 1; k <= s.boxes; k++)
          out.push({ code: slotCode(s.rack, b, l, k), seg: s.id, rack: s.rack, bay: b, level: l, box: k, dist: travel(layout, s, b, l) + k * 0.4, leak: !!s.leak });
  return out;
}

export function validateLayout(L) {
  if (!L || !L.dock || !Array.isArray(L.segments)) throw Error('Format denah tidak dikenal.');
  const bays = new Set();
  for (const s of L.segments) {
    if (!/^[A-Z]$/.test(s.rack)) throw Error(`Huruf rak ${s.rack} tidak valid.`);
    if (!(s.from >= 1 && s.to >= s.from && s.to <= 99)) throw Error(`Nomor bay segmen ${s.id} tidak valid.`);
    if (!(s.levels >= 1 && s.levels <= 9 && s.boxes >= 1 && s.boxes <= 30)) throw Error(`Tingkat 1–9 dan box 1–30 pada segmen ${s.id}.`);
    for (let b = s.from; b <= s.to; b++) { const k = s.rack + b; if (bays.has(k)) throw Error(`Bay ${s.rack}${pad(b)} dipakai dua segmen.`); bays.add(k); }
  }
  return L;
}
