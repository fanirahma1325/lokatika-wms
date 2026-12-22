// Komponen bersama: format, dialog, toast, denah SVG, tampak rak, QR, pemindai.
import { PLAN, bayRect, routePoints, pad, parseSlot } from './layout.js';
import { slotZone } from './slotting.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export const fmt = x => (x === null || x === undefined || Number.isNaN(x)) ? '—' : nf.format(x);
export const pct = (x, d = 1) => (x === null || x === undefined || !Number.isFinite(x)) ? '—' : `${(x * 100).toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })}%`;
export const when = iso => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const today = () => new Date().toLocaleDateString('en-CA');
export const zoneRank = { Z1: 0, Z2: 1, Z3: 2, Z4: 3, Z0: 4 };

export function toast(text, error = false) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = text; el.className = error ? 'show error' : 'show';
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.className = ''), error ? 6000 : 3200);
}

export function openDialog(title, html, { wide = false, onClose } = {}) {
  let d = $('#dialog');
  if (!d) { d = document.createElement('dialog'); d.id = 'dialog'; document.body.append(d); d.addEventListener('close', () => { d._onClose?.(); d._onClose = null; }); d.addEventListener('click', e => { if (e.target === d) d.close(); }); }
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<div class="dlg-head"><h2>${title}</h2><button class="icon-btn" data-close aria-label="Tutup">✕</button></div><div class="dlg-body">${html}</div>`;
  d._onClose = onClose;
  $('[data-close]', d).onclick = () => d.close();
  if (!d.open) d.showModal();
  return d;
}
export const closeDialog = () => $('#dialog')?.open && $('#dialog').close();

export const tag = (code, size = '') => {
  const p = parseSlot(code);
  if (!p) return `<span class="loc-tag empty ${size}">Belum ada box</span>`;
  return `<span class="loc-tag ${size}" aria-label="Rak ${p.rack}, bay ${p.bay}, tingkat ${p.level}, box ${p.box}"><b>${p.rack}${pad(p.bay)}</b><i>-</i>${p.level}<i>-</i>${pad(p.box)}</span>`;
};
export const zoneChip = z => `<span class="zone-chip ${z?.toLowerCase() || 'z0'}">${esc(z || '—')}</span>`;
export const classChip = (abc, fsn) => `<span class="class-chip">${esc(abc || '–')}<span>${esc(fsn || '–')}</span></span>`;

// Zona dominan per bay untuk pewarnaan denah.
export function bayZones(assign, byCode) {
  const out = {};
  for (const [slot, list] of Object.entries(assign)) {
    const p = parseSlot(slot); if (!p || !list.length) continue;
    const key = p.rack + p.bay;
    for (const c of list) { const it = byCode.get(c), z = it ? slotZone(it) : 'Z3'; if (!out[key] || zoneRank[z] < zoneRank[out[key]]) out[key] = z; }
  }
  return out;
}

export function floorSvg({ layout, zones = {}, target = null, selected = null, editable = false, showRoute = true, compact = false, focus = false }) {
  const t = target ? parseSlot(target) : null;
  const tSeg = t && layout.segments.find(s => s.rack === t.rack && t.bay >= s.from && t.bay <= s.to);
  const segs = layout.segments.map(s => {
    const bays = [];
    for (let b = s.from; b <= s.to; b++) {
      const r = bayRect(s, b), z = zones[s.rack + b] || 'empty', hit = t && tSeg === s && t.bay === b;
      bays.push(`<rect class="bay ${z.toLowerCase()} ${hit ? 'hit' : ''}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>` +
        (compact ? '' : `<text class="bay-no" x="${r.x + r.w / 2}" y="${r.y + r.h / 2 + 5}">${b}</text>`));
    }
    const portrait = s.h >= s.w;
    const lx = portrait ? s.x + s.w / 2 : s.x - 22, ly = portrait ? s.y + s.h + 30 : s.y + s.h / 2 + 8;
    return `<g class="seg ${selected === s.id ? 'selected' : ''} ${editable ? 'editable' : ''} ${s.leak ? 'leak' : ''}" data-seg="${s.id}" tabindex="0" role="button" aria-label="Rak ${s.rack} bay ${s.from} sampai ${s.to}">
      <rect class="seg-frame" x="${s.x - 4}" y="${s.y - 4}" width="${s.w + 8}" height="${s.h + 8}" rx="6"/>${bays.join('')}${s.leak ? `<rect class="leak-hatch" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>` : ''}
      <text class="rack-letter" x="${lx}" y="${ly}">${s.rack}</text></g>`;
  }).join('');
  const rooms = layout.rooms.map(r => `<g class="room"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>${r.label.split('\n').map((l, i) => `<text x="${r.x + r.w / 2}" y="${r.y + r.h / 2 - 8 + i * 30}">${esc(l)}</text>`).join('')}</g>`).join('');
  const route = t && tSeg && showRoute ? `<polyline class="route" points="${routePoints(layout, tSeg, t.bay).map(p => p.join(',')).join(' ')}"/>` : '';
  const d = layout.dock;
  let vb = `0 0 ${PLAN.w} ${PLAN.h}`;
  if (focus && t && tSeg) { // potong denah di sekitar rute agar terbaca di layar iPad
    const pts = routePoints(layout, tSeg, t.bay), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    let x0 = Math.min(...xs) - 170, x1 = Math.max(...xs) + 170, y0 = Math.min(...ys) - 170, y1 = Math.max(...ys) + 170;
    const w = Math.max(x1 - x0, 640), h = Math.max(y1 - y0, 560), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    vb = `${Math.max(0, Math.min(PLAN.w - w, cx - w / 2))} ${Math.max(0, Math.min(PLAN.h - h, cy - h / 2))} ${Math.min(w, PLAN.w)} ${Math.min(h, PLAN.h)}`;
  }
  return `<svg class="floor" viewBox="${vb}" role="img" aria-label="Denah Gudang E-Tiket"><defs><pattern id="hatch" width="10" height="10" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="4" height="10" fill="currentColor"/></pattern></defs>
    <rect class="wall" x="26" y="74" width="1008" height="1680" rx="4"/>${rooms}${route}${segs}
    <g class="dock ${editable ? 'editable' : ''}" data-dock="1"><circle cx="${d.x}" cy="${d.y}" r="26"/><text x="${d.x}" y="${d.y + 9}">⇵</text></g></svg>`;
}

// Tampak depan segmen: tiap bay berisi tingkat (atas → bawah) × box.
export function elevation(seg, { assign, byCode, stock, target = null, draggable = false, bays = null }) {
  const list = bays || Array.from({ length: seg.to - seg.from + 1 }, (_, i) => seg.to - i);
  return `<div class="elev ${draggable ? 'drag' : ''}" style="--boxes:${seg.boxes}">${list.map(b => `<section class="elev-bay"><header>Bay ${seg.rack}${pad(b)}</header>${Array.from({ length: seg.levels }, (_, i) => seg.levels - i).map(l => `<div class="elev-row"><span class="lvl">T${l}</span>${Array.from({ length: seg.boxes }, (_, k) => {
    const code = `${seg.rack}${pad(b)}-${l}-${pad(k + 1)}`, skus = assign[code] || [];
    const zs = skus.map(c => { const it = byCode.get(c); return it ? slotZone(it) : 'Z3'; }).sort((a, b) => zoneRank[a] - zoneRank[b]);
    const first = byCode.get(skus[0]);
    return `<button class="box ${zs[0]?.toLowerCase() || 'empty'} ${code === target ? 'hit' : ''}" data-slot="${code}" title="${esc(code)}${first ? ' · ' + esc(first.n) : ''}">
      <span class="box-no">${pad(k + 1)}</span>${skus.length ? `<span class="box-n">${skus.length > 1 ? skus.length + ' SKU' : esc(first.n.slice(0, 18))}</span>` : '<span class="box-n muted">kosong</span>'}</button>`;
  }).join('')}</div>`).join('')}</section>`).join('')}</div>`;
}

export function qrSvg(text, cell = 4) {
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: cell * 4, scalable: true });
}

// Pemindai: kamera live (HTTPS/localhost), foto (semua iPad), atau scanner Bluetooth/USB mode keyboard.
let controls = null;
export function stopScan() { try { controls?.stop(); } catch {} controls = null; const v = $('#scan-video'); v?.srcObject?.getTracks().forEach(t => t.stop()); }
export function openScanner(onCode, title = 'Pindai kode') {
  const live = window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.ZXingBrowser;
  const d = openDialog(title, `
    ${live ? '<div class="scan-view"><video id="scan-video" playsinline muted></video><div class="scan-frame"></div></div>' : ''}
    <p class="hint" id="scan-msg">${live ? 'Arahkan kamera ke QR label box atau barcode barang.' : 'Kamera langsung butuh HTTPS. Pakai tombol Foto kode — kamera iPad tetap terbuka.'}</p>
    <div class="scan-actions">
      <label class="btn ${live ? '' : 'primary'} big">Foto kode<input id="scan-photo" type="file" accept="image/*" capture="environment" hidden></label>
    </div>
    <form id="scan-form" class="scan-form"><input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ketik / scanner Bluetooth: A03-2-04 atau SKU-0001" aria-label="Kode"><button class="btn primary">Cari</button></form>
    <p class="hint">Punya scanner Bluetooth? Langsung pindai saja — tidak perlu mengetuk kolom.</p>`, { onClose: () => { stopScan(); window.__scanSink = null; } });
  const done = code => { window.__scanSink = null; stopScan(); closeDialog(); onCode(code); };
  window.__scanSink = done;
  $('#scan-form', d).onsubmit = e => { e.preventDefault(); const v = new FormData(e.target).get('code'); if (String(v).trim()) done(String(v).trim()); };
  $('#scan-photo', d).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const msg = $('#scan-msg'); msg.textContent = 'Membaca kode…';
    const url = URL.createObjectURL(f);
    try { const r = await new ZXingBrowser.BrowserMultiFormatReader().decodeFromImageUrl(url); done(r.getText()); }
    catch { msg.textContent = 'Kode belum terbaca. Foto lebih dekat, terang, dan seluruh kode terlihat.'; }
    finally { URL.revokeObjectURL(url); e.target.value = ''; }
  };
  if (live) {
    new ZXingBrowser.BrowserMultiFormatReader().decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, $('#scan-video'), (res, err, c) => { if (res) { c.stop(); done(res.getText()); } })
      .then(c => { controls = c; }).catch(err => { $('#scan-msg').textContent = err.name === 'NotAllowedError' ? 'Izin kamera ditolak. Pakai Foto kode atau ketik kode.' : 'Kamera tidak dapat dibuka. Pakai Foto kode atau ketik kode.'; });
  } else setTimeout(() => $('#scan-form input', d)?.focus(), 50);
}

export function download(name, content, type = 'application/json') {
  const b = new Blob([content], { type }), u = URL.createObjectURL(b), a = document.createElement('a');
  a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1500);
}
export const csv = rows => '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n');
