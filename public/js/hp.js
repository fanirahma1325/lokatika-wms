// Lokatika HP — prototipe pemindaian dengan kamera ponsel.
// Alur: pilih mode (Cari / Ambil / Simpan / Hitung / Peta), plus Pindah box dari kartu barang → pindai barang atau label box → catat. Data sama dengan iPad & backoffice.
import { boot, view, getState, getMode, onChange, record, resolveCode, search, itemOf, contents, setClient } from './store.js';
import { mountSync, mountAccount } from './syncbar.js';
import { $, $$, esc, fmt, tag, zoneChip, classChip, toast, floorSvg, elevation, bayZones } from './ui.js';
import { parseSlot, slotsOf } from './layout.js';
import { recommendSlots, orderCheck, CONDITIONS } from './advisor.js';
import { onScan } from './hid.js';
import { catOf, thumb, tileBg } from './etiket.js';
import { currentSession, login, logout } from './auth.js';
import { mountTika } from './tika.js';
import { stockView, bindStock, newStockState } from './insight.js';

let me = null;   // akun petugas yang sedang masuk
const operator = () => (me && me.exp > Date.now() ? me.nama || me.user : '');
let pickSt = newStockState();
let mapSeg = null, mapTarget = null;   // rak yang dipilih & box tujuan di peta
let move = null;                       // alur pindah box: { it, from, to }
let mode = 'cari', flow = null, controls = null, last = { code: '', at: 0 }, recent = [];

// ---------------- kamera ----------------
const secure = () => window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.ZXingBrowser;
function camMsg(t) { $('#cam-msg').textContent = t || ''; }
async function startCam() {
  if (!secure()) { camMsg('Kamera langsung butuh HTTPS. Buka alamat https:// dari server, atau pakai tombol kamera di samping kolom kode.'); return; }
  $('#start').hidden = true; $('#cam').classList.add('live'); camMsg('Arahkan ke QR / barcode');
  try {
    const reader = new ZXingBrowser.BrowserMultiFormatReader();
    controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false }, $('#video'), res => { if (res) onCode(res.getText(), 'kamera'); });
    $('#stop').hidden = false;
    if (controls.switchTorch) { $('#torch').hidden = false; let on = false; $('#torch').onclick = () => { on = !on; controls.switchTorch(on).catch(() => {}); }; }
  } catch (err) {
    stopCam(); camMsg(err.name === 'NotAllowedError' ? 'Izin kamera ditolak. Izinkan kamera di pengaturan browser, atau pakai tombol foto kode.' : 'Kamera tidak dapat dibuka. Pakai tombol foto kode.');
  }
}
function stopCam() { try { controls?.stop(); } catch {} controls = null; $('#cam').classList.remove('live'); $('#start').hidden = false; $('#stop').hidden = true; $('#torch').hidden = true; }

let actx = null;
function feedback(ok = true) {
  try { navigator.vibrate?.(ok ? 60 : [80, 60, 80]); } catch {}
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = ok ? 1320 : 330; g.gain.value = .08;
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + (ok ? .09 : .25));
  } catch {}
}

// ---------------- alur pindai ----------------
function onCode(raw, via) {
  const code = String(raw || '').trim(); if (!code) return;
  const now = Date.now();
  if (code === last.code && now - last.at < 2500) return;   // kamera membaca kode yang sama berulang-ulang
  last = { code, at: now };
  const r = resolveCode(code);
  if (r.kind === 'unknown' || r.kind === 'invalid' || r.kind === 'rack') {
    const hits = search(code, 8);
    if (hits.length) { feedback(true); return showList(hits, `Hasil cari “${code}”`); }
    feedback(false); return toast(`Kode ${code} tidak dikenal.`, true);
  }
  feedback(true);
  recent = recent.filter(x => x.code !== r.id); recent.unshift({ code: r.id, kind: r.kind, at: now, via }); recent = recent.slice(0, 8); renderRecent();
  if (mode === 'cari') return r.kind === 'item' ? showItem(r.id) : showBox(r.id);
  if (mode === 'ambil' || mode === 'simpan') return flowScan(r);
  if (mode === 'hitung') return r.kind === 'slot' ? showCount(r.id) : showCount(view().slotOf[r.id], r.id);
  if (mode === 'pindah') return r.kind === 'slot' ? chooseTarget(r.id) : beginMove(r.id);
  if (mode === 'peta') return mapTo(r.kind === 'slot' ? r.id : view().slotOf[r.id], r.kind === 'item' ? r.id : null);
}

// ---------------- peta ----------------
function sayWhere(slot) {
  const p = parseSlot(slot);
  return p ? `Rak <b>${esc(p.rack)}</b>, bay <b>${p.bay}</b>, tingkat <b>${p.level}</b>, box ke-<b>${p.box}</b>` : 'Barang ini belum punya box.';
}
function segOf(slot) {
  const p = slot ? parseSlot(slot) : null;
  return p ? getState().layout.segments.find(g => g.rack === p.rack && p.bay >= g.from && p.bay <= g.to) : null;
}
const LEGEND = `<div class="legend hp-legend"><span><b>Box tujuan berkedip</b></span><span><i style="background:var(--z1)"></i>Z1</span><span><i style="background:var(--z2)"></i>Z2</span><span><i style="background:var(--z3)"></i>Z3</span><span><i style="background:var(--z4)"></i>Z4</span></div>`;
// Peta kecil di kartu barang / alur ambil-simpan: denah dipotong di sekitar rute + tampak depan bay tujuan.
function miniMap(slot, open = true) {
  if (!slot) return '';
  const s = getState(), v = view(), p = parseSlot(slot), seg = segOf(slot);
  return `<details class="hp-mini" ${open ? 'open' : ''}><summary>Peta &amp; rute dari pintu</summary>
    <div class="hp-floor">${floorSvg({ layout: s.layout, zones: bayZones(s.assign, v.byCode), target: slot, focus: true })}</div>
    ${seg ? `<div class="hp-elev">${elevation(seg, { assign: s.assign, byCode: v.byCode, stock: v.stock, target: slot, bays: [p.bay] })}</div>` : ''}
    <p class="hp-say">${sayWhere(slot)}</p></details>`;
}
function mapTo(slot, code = null) {
  if (!slot) { if (code) toast('Barang ini belum punya box.', true); return renderMap(null); }
  renderMap(slot);
}
function renderMap(target = mapTarget) {
  const s = getState(), v = view();
  mapTarget = target || null;
  const tSeg = segOf(mapTarget), seg = tSeg || s.layout.segments.find(g => g.id === mapSeg) || null;
  mapSeg = seg?.id || null;
  const p = mapTarget ? parseSlot(mapTarget) : null, list = mapTarget ? contents(mapTarget) : [];
  $('#res').innerHTML = `<article class="hp-card hp-map">
    ${mapTarget ? `<div class="hp-where"><span>Rute ke box</span>${tag(mapTarget, 'xl')}</div><p class="hp-say">${sayWhere(mapTarget)}</p>` : '<h3>Peta gudang</h3>'}
    <div class="hp-floor">${floorSvg({ layout: s.layout, zones: bayZones(s.assign, v.byCode), selected: mapSeg, target: mapTarget, showRoute: !!mapTarget })}</div>
    ${LEGEND}
    ${seg ? `<h3 class="hp-map-sub">Rak ${esc(seg.rack)} · bay ${seg.from}–${seg.to} · ${seg.levels} tingkat × ${seg.boxes} box</h3>
      <div class="hp-elev">${elevation(seg, { assign: s.assign, byCode: v.byCode, stock: v.stock, target: mapTarget, bays: p ? [p.bay] : null })}</div>
      <p class="hp-hint">Ketuk box untuk melihat isinya.</p>` : '<p class="hp-hint">Ketuk rak pada denah untuk melihat isi box.</p>'}
    ${list.length ? `<div class="hp-list">${list.map(it => `<button data-c="${esc(it.c)}">${thumb(catOf(it), 32)}<span><b>${esc(it.n)}</b><small>${esc(it.c)} · ${fmt(v.stock[it.c])} ${esc(it.u)}</small></span>${zoneChip(it.z)}</button>`).join('')}</div>` : ''}
    ${mapTarget ? `<div class="hp-acts"><button data-go="ambil">Ambil</button><button data-go="simpan">Simpan</button><button data-go="hitung">Hitung</button></div><button class="hp-skip" id="map-all">Lihat seluruh rak ${esc(seg?.rack || '')}</button>` : ''}
  </article>`;
  const pickSeg = g => { mapSeg = g.dataset.seg; renderMap(null); };
  $$('#res .floor .seg').forEach(g => { g.onclick = () => pickSeg(g); g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSeg(g); } }; });
  $$('#res .elev .box').forEach(b => b.onclick = () => renderMap(b.dataset.slot));
  $$('#res .hp-map .hp-list [data-c]').forEach(b => b.onclick = () => { setMode('cari'); showItem(b.dataset.c); });
  $$('#res .hp-map [data-go]').forEach(b => b.onclick = () => {
    const slot = mapTarget, first = contents(slot)[0]?.c; setMode(b.dataset.go);
    if (b.dataset.go === 'hitung') return showCount(slot);
    if (first) beginFlow(first); else toast('Box kosong. Pindai barangnya.', true);
  });
  const all = $('#map-all'); if (all) all.onclick = () => renderMap(null);
}

function setStep(t) { $('#step').innerHTML = t || ''; }
function renderPicked() {
  const el = $('#res'); el.innerHTML = `<div class="lk-wrap hp-picked-wrap">${stockView(pickSt, { me: operator(), compact: true })}</div>`;
  bindStock(el, pickSt, renderPicked, c => { setMode('cari'); showItem(c); }, operator());
}
function setMode(m) {
  mode = m; flow = null; move = null; $$('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  document.body.classList.toggle('hp-picked', m === 'stok');
  document.body.classList.toggle('hp-map', m === 'peta');
  if (m === 'stok') { stopCam(); setStep(''); renderPicked(); return; }
  if (m === 'peta') { stopCam(); setStep('Ketuk rak untuk melihat box, atau ketik kode/nama barang untuk menampilkan rutenya.'); renderMap(); return; }
  setStep({ cari: 'Pindai <b>barang</b> atau <b>label box</b> untuk melihat lokasi & stok.', ambil: 'Langkah 1 · Pindai <b>barang</b> yang mau diambil (atau label box-nya).', simpan: 'Langkah 1 · Pindai <b>barang</b> yang datang.', hitung: 'Pindai <b>label box</b> yang mau dihitung.' }[m]);
  $('#res').innerHTML = '';
}

function flowScan(r) {
  const v = view();
  if (flow?.step === 'done' && Date.now() - flow.doneAt < 4000) return;   // jeda sebentar setelah mencatat
  if (!flow || flow.step === 'done') {
    if (r.kind === 'slot') { const list = contents(r.id); if (!list.length) return toast('Box kosong. Pindai barangnya.', true); return showList(list, `Isi box ${r.id} — pilih barang`); }
    return beginFlow(r.id);
  }
  if (flow.step === 'verify') {
    if (r.kind === 'item') return beginFlow(r.id);       // ganti barang
    if (r.id === flow.slot) { flow.verified = true; flow.step = 'qty'; feedback(true); return renderFlow(); }
    feedback(false); flow.wrong = r.id; return renderFlow();
  }
  if (flow.step === 'qty' && r.kind === 'item' && r.id !== flow.it.c) return beginFlow(r.id);
}
function beginFlow(code) {
  const it = itemOf(code); if (!it) return toast('Barang tidak ditemukan.', true);
  const v = view();
  let slot = v.slotOf[it.c];
  if (mode === 'simpan' && !slot) slot = recommendSlots(it, getState(), v, 1)[0]?.code;
  flow = { it, slot, step: slot ? 'verify' : 'qty', verified: false, t0: Date.now(), wrong: null };
  renderFlow();
}

function itemHead(it) {
  const c = catOf(it), v = view();
  return `<div class="hp-item"><span class="hp-ic" style="${tileBg(c)}">${thumb(c, 40)}</span><div><b>${esc(it.n)}</b><small>${esc(it.c)} · ${classChip(it.abc, it.fsn)} ${zoneChip(it.z)}</small><small class="hp-stock">Stok <b>${fmt(v.stock[it.c])}</b> ${esc(it.u)}</small></div></div>`;
}
function renderFlow() {
  const f = flow, kind = mode === 'ambil' ? 'Ambil' : 'Simpan';
  if (f.step === 'verify') setStep(`Langkah 2 · Pergi ke box di bawah, lalu <b>pindai label box</b> untuk memastikan.`);
  if (f.step === 'qty') setStep(`Langkah 3 · Isi jumlah lalu catat.`);
  $('#res').innerHTML = `<article class="hp-card">${itemHead(f.it)}
    <div class="hp-where"><span>${kind === 'Ambil' ? 'Ambil di' : 'Simpan ke'}</span>${tag(f.slot, 'xl')}</div>
    ${f.step === 'verify' ? miniMap(f.slot) : ''}
    ${f.wrong ? `<div class="hp-alert bad"><b>Box salah!</b> Yang dipindai ${esc(f.wrong)}, seharusnya ${esc(f.slot)}.</div>` : ''}
    ${f.verified ? `<div class="hp-alert ok"><b>✓ Box cocok.</b> Isi jumlah ${kind.toLowerCase()}.</div>` : ''}
    ${f.step === 'qty' ? `<form class="hp-qty" id="qty"><button type="button" data-d="-1">−</button><input name="qty" type="number" inputmode="decimal" min="0" step="any" placeholder="0" required aria-label="Jumlah"><button type="button" data-d="1">+</button><span>${esc(f.it.u)}</span>
      <button class="hp-go" type="submit">Catat ${kind.toLowerCase()}</button></form>` : `<button class="hp-skip" id="skip">Lewati verifikasi (catat tanpa pindai box)</button>`}
  </article>`;
  bindFlow();
}
function bindFlow() {
  const q = $('#qty');
  if (q) {
    const inp = q.qty; setTimeout(() => inp.focus(), 50);
    $$('[data-d]', q).forEach(b => b.onclick = () => { inp.value = Math.max(0, (+inp.value || 0) + +b.dataset.d); });
    q.onsubmit = e => { e.preventDefault(); save(+inp.value); };
  }
  const s = $('#skip'); if (s) s.onclick = () => { flow.step = 'qty'; renderFlow(); };
}
async function save(qty) {
  const f = flow, by = await needOperator(); if (!by) return;
  try {
    if (mode === 'simpan' && view().slotOf[f.it.c] !== f.slot) await record({ type: 'relocate', sku: f.it.c, to: f.slot, slot: view().slotOf[f.it.c] || '', by, user: me?.user, note: 'Box ditetapkan saat simpan dari HP' });
    await record({ type: mode === 'ambil' ? 'out' : 'in', sku: f.it.c, qty, by, user: me?.user, slot: f.slot, dur: Date.now() - f.t0, verified: f.verified, note: 'Dicatat dari HP' });
    feedback(true); toast(`${mode === 'ambil' ? 'Ambil' : 'Simpan'} ${fmt(qty)} ${f.it.u} tercatat${f.verified ? ' · terverifikasi' : ''}.`);
    flow.step = 'done'; flow.doneAt = Date.now();
    $('#res').innerHTML = `<article class="hp-card done">${itemHead(f.it)}<div class="hp-alert ok"><b>Tercatat.</b> Stok sekarang ${fmt(view().stock[f.it.c])} ${esc(f.it.u)}.</div><button class="hp-go" id="again">Pindai barang berikutnya</button></article>`;
    $('#again').onclick = () => setMode(mode);
  } catch (err) { feedback(false); if (err.auth) { me = null; renderWho(); } toast(err.message, true); }
}

// ---------------- tampilan cari ----------------
function showItem(code) {
  const it = itemOf(code), v = view(), slot = v.slotOf[code], r = orderCheck(it, v.stock[code], getState().settings);
  setStep('Pindai lagi untuk barang lain.');
  $('#res').innerHTML = `<article class="hp-card">${itemHead(it)}
    <div class="hp-where"><span>Lokasi</span>${tag(slot, 'xl')}</div>
    <div class="hp-facts"><div><b>${fmt(Math.round((it.xd || 0) * 30))}</b><span>keluar/bulan</span></div><div><b>${r.cover === null ? '—' : fmt(Math.round(r.cover))}</b><span>hari cukup</span></div><div><b>${esc(it.z)}</b><span>zona</span></div></div>
    <div class="hp-alert ${r.verdict === 'jangan' ? 'bad' : r.verdict === 'pesan' ? 'warn' : 'ok'}"><b>${r.label}</b> ${esc(r.why)}</div>
    ${miniMap(slot)}
    <div class="hp-acts"><button data-go="ambil">Ambil</button><button data-go="simpan">Simpan</button><button data-go="hitung">Hitung</button><button data-go="pindah">Pindah box</button><button data-go="peta">Peta</button></div></article>`;
  $$('[data-go]').forEach(b => b.onclick = () => { const g = b.dataset.go; if (g === 'pindah') return beginMove(code); setMode(g); if (g === 'peta') return mapTo(slot, code); g === 'hitung' ? showCount(slot, code) : beginFlow(code); });
}
function showBox(slot) {
  const list = contents(slot);
  showList(list, `Box ${slot} · ${list.length} SKU`, slot);
}
function showList(list, title, slot = null) {
  const v = view();
  $('#res').innerHTML = `<article class="hp-card"><h3>${slot ? tag(slot, 'lg') : ''} ${esc(title)}</h3>
    ${list.length ? `<div class="hp-list">${list.map(it => `<button data-c="${esc(it.c)}">${thumb(catOf(it), 32)}<span><b>${esc(it.n)}</b><small>${esc(it.c)} · ${fmt(v.stock[it.c])} ${esc(it.u)}</small></span>${tag(v.slotOf[it.c], 'sm')}</button>`).join('')}</div>` : '<p class="hint">Box ini kosong.</p>'}
    ${slot && list.length ? `<button class="hp-go" id="count-box">Hitung box ini</button>` : ''}</article>`;
  $$('.hp-list [data-c]').forEach(b => b.onclick = () => mode === 'peta' ? mapTo(view().slotOf[b.dataset.c], b.dataset.c) : (mode === 'ambil' || mode === 'simpan') ? beginFlow(b.dataset.c) : showItem(b.dataset.c));
  const cb = $('#count-box'); if (cb) cb.onclick = () => { setMode('hitung'); showCount(slot); };
}

// ---------------- pindah box ----------------
// Alur: barang → pindai/pilih box tujuan → periksa → catat. Lokasi diperbarui, kode barang tetap.
function beginMove(code) {
  const it = itemOf(code); if (!it) return toast('Barang tidak ditemukan.', true);
  mode = 'pindah'; flow = null; stopCam();
  $$('#modes button').forEach(b => b.classList.remove('on'));
  document.body.classList.remove('hp-map', 'hp-picked');
  move = { it, from: view().slotOf[it.c] || '', to: '' };
  renderMove();
}
function chooseTarget(raw) {
  if (!move) return;
  const r = resolveCode(raw);
  if (r.kind !== 'slot') { feedback(false); return toast(r.kind === 'item' ? 'Itu label barang. Pindai label box tujuan.' : `Kode box ${String(raw).trim()} tidak ada di denah.`, true); }
  if (r.id === move.from) { feedback(false); return toast(`Barang sudah di box ${r.id}. Pilih box lain.`, true); }
  feedback(true); move.to = r.id; renderMove();
}
function renderMove() {
  const m = move, s = getState(), v = view();
  const empties = slotsOf(s.layout).filter(x => !(s.assign[x.code] || []).length && x.code !== m.from).sort((a, b) => a.dist - b.dist).slice(0, 6);
  const others = m.to ? (s.assign[m.to] || []).filter(c => c !== m.it.c).map(itemOf).filter(Boolean) : [];
  setStep(m.to ? 'Langkah 3 · Periksa box tujuan, lalu <b>pindahkan</b>.' : 'Langkah 2 · Pindai <b>label box tujuan</b>, ketik kodenya, atau pilih box kosong.');
  $('#res').innerHTML = `<article class="hp-card hp-move">${itemHead(m.it)}
    <div class="hp-where"><span>Sekarang di</span>${m.from ? tag(m.from, 'xl') : '<b>Belum punya box</b>'}</div>
    ${m.to ? `<div class="hp-move-to"><span>Pindah ke</span>${tag(m.to, 'xl')}</div>
      ${others.length ? `<div class="hp-alert warn"><b>Box tujuan sudah berisi ${others.length} barang lain:</b> ${others.slice(0, 3).map(x => esc(x.n)).join(', ')}${others.length > 3 ? ', …' : ''}. Barang akan digabung di box ini.</div>` : '<div class="hp-alert ok"><b>Box tujuan kosong.</b></div>'}
      ${miniMap(m.to)}
      <button class="hp-go" id="mv-save">Pindahkan ke ${esc(m.to)}</button>
      <button class="hp-skip" id="mv-change">Ganti box tujuan</button>`
    : `<form class="hp-manual hp-mv-form" id="mv-form"><input name="to" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Kode box tujuan, mis. F02-1-03" aria-label="Kode box tujuan"><button>Pilih</button></form>
      <p class="hp-hint">Atau buka kamera di atas dan pindai label box tujuan. Box kosong terdekat dari pintu:</p>
      <div class="hp-chips">${empties.map(e => `<button type="button" data-to="${e.code}">${e.code}</button>`).join('') || '<span class="hp-hint">Tidak ada box kosong.</span>'}</div>
      <button class="hp-skip" id="mv-cam">Buka kamera untuk pindai box</button>`}
  </article>`;
  const f = $('#mv-form'); if (f) f.onsubmit = e => { e.preventDefault(); chooseTarget(e.target.to.value); };
  $$('#res [data-to]').forEach(b => b.onclick = () => chooseTarget(b.dataset.to));
  const cam = $('#mv-cam'); if (cam) cam.onclick = () => { startCam(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const ch = $('#mv-change'); if (ch) ch.onclick = () => { move.to = ''; renderMove(); };
  const sv = $('#mv-save'); if (sv) sv.onclick = saveMove;
}
async function saveMove() {
  const m = move, by = await needOperator(); if (!by) return;
  try {
    await record({ type: 'relocate', sku: m.it.c, to: m.to, slot: m.from, by, user: me?.user, note: 'Dipindah dari HP' });
    feedback(true); toast(`Dipindah ke ${m.to}.`);
    $('#res').innerHTML = `<article class="hp-card done">${itemHead(m.it)}
      <div class="hp-alert ok"><b>Pindah box tercatat.</b> ${m.from ? `${esc(m.from)} → ` : ''}${esc(m.to)}. Jangan lupa pindahkan fisik etiketnya ke box baru.</div>
      <button class="hp-go" id="again">Selesai</button></article>`;
    setStep('');
    $('#again').onclick = () => setMode('cari');
    move = null;
  } catch (err) { feedback(false); if (err.auth) { me = null; renderWho(); } toast(err.message, true); }
}

// ---------------- hitung ----------------
function showCount(slot, only = null) {
  if (!slot) return toast('Barang belum punya box.', true);
  const v = view(), list = contents(slot).filter(it => !only || it.c === only);
  setStep(`Hitung isi box ${esc(slot)}. Isi yang dihitung saja.`);
  $('#res').innerHTML = `<article class="hp-card"><h3>${tag(slot, 'lg')} Hitung box</h3>
    <form id="count">${list.map(it => `<div class="hp-count"><div><b>${esc(it.n)}</b><small>${esc(it.c)} · sistem ${fmt(v.stock[it.c])} ${esc(it.u)}</small></div>
      <input name="${esc(it.c)}" type="number" inputmode="decimal" min="0" step="any" placeholder="hasil" aria-label="Hasil hitung ${esc(it.n)}">
      <select name="cond:${esc(it.c)}" aria-label="Kondisi">${Object.entries(CONDITIONS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>`).join('')}
    <button class="hp-go">Simpan hitung</button></form></article>`;
  $('#count').onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target), rows = [...fd].filter(([k, x]) => !k.startsWith('cond:') && String(x).trim() !== '');
    if (!rows.length) return toast('Isi minimal satu hasil hitung.', true);
    const by = await needOperator(); if (!by) return;
    try { let diff = 0; for (const [sku, x] of rows) { const r = await record({ type: 'count', sku, qty: +x, by, user: me?.user, slot, cond: fd.get('cond:' + sku) || 'ok', note: 'Dihitung dari HP' }); if (r.d) diff++; }
      feedback(true); toast(`${rows.length} SKU dihitung · ${diff} selisih.`); setMode('hitung'); } catch (err) { if (err.auth) { me = null; renderWho(); } toast(err.message, true); }
  };
}

// ---------------- petugas, riwayat ----------------
function needOperator() {
  const cur = operator(); if (cur) return Promise.resolve(cur);
  return new Promise(ok => {
    $('#op')?.remove();
    $('#res').insertAdjacentHTML('afterbegin', `<article class="hp-card hp-op" id="op"><h3>Masuk petugas</h3>
      <p class="hp-hint">Sesi berakhir. Masuk lagi dengan akun petugas untuk melanjutkan.</p>
      <form id="lg" class="hp-login" autocomplete="on"><input name="user" placeholder="Nama pengguna" autocomplete="username" autocapitalize="none" spellcheck="false" required>
      <input name="pass" type="password" placeholder="Password" autocomplete="current-password" required>
      <p class="hp-err" id="lg-err" role="alert"></p><div class="hp-acts"><button type="button" id="lg-x">Batal</button><button class="hp-go">Masuk</button></div></form></article>`);
    $('#lg-x').onclick = () => { $('#op').remove(); ok(''); };
    $('#lg').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      const r = await login(f.get('user'), f.get('pass'), { remember: true });
      if (!r.ok) { $('#lg-err').textContent = r.error; return; }
      me = r.session; $('#op').remove(); renderWho(); toast(`Masuk sebagai ${operator()}.`); ok(operator());
    };
  });
}
function renderWho() { if (!$('#who')) return; const n = operator(); $('#who').textContent = n ? n.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?'; $('#who').title = n ? `${n} — ketuk untuk keluar` : 'Masuk petugas'; }
function renderRecent() {
  $('#recent').innerHTML = recent.map(r => { const it = r.kind === 'item' ? itemOf(r.code) : null; return `<button class="hp-rec" data-r="${esc(r.code)}">${r.kind === 'slot' ? tag(r.code, 'sm') : `<span>${esc(it?.n || r.code)}</span>`}<small>${new Date(r.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · ${r.via}</small></button>`; }).join('');
  $$('[data-r]').forEach(b => b.onclick = () => { last.code = ''; onCode(b.dataset.r, 'riwayat'); });
}

// ---------------- mulai ----------------
function watchRes() {
  new MutationObserver(() => {
    const has = $('#res').children.length > 0; $('#cam').classList.toggle('compact', has);
    if (has) requestAnimationFrame(() => $('#res').firstElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }).observe($('#res'), { childList: true });
}

async function main() {
  setClient('hp'); mountSync($('#sync-pill'), { compact: true });
  const [s] = await Promise.all([window.__session || currentSession(), boot()]); me = s; if (!me) return; watchRes();
  mountAccount($('#acct'), me, { loginPage: 'masuk.html', links: [['./', 'Buka aplikasi iPad'], ...(me.role === 'admin' ? [['admin.html', 'Buka Backoffice']] : [])] });
  $('#foot').innerHTML = `<a href="./">Aplikasi iPad</a>${me.role === 'admin' ? ' · <a href="admin.html">Backoffice</a>' : ''} · <span>${getMode() === 'server' ? 'Tersinkron dengan iPad & Backoffice' : 'Mode perangkat'}</span>`;
  renderWho(); setMode('cari');
  $$('#modes button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $('#start').onclick = startCam; $('#stop').onclick = stopCam;
  $('#manual').onsubmit = e => { e.preventDefault(); const x = e.target.code.value; e.target.code.value = ''; last.code = ''; onCode(x, 'ketik'); };
  $('#photo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const url = URL.createObjectURL(f);
    try { const r = await new ZXingBrowser.BrowserMultiFormatReader().decodeFromImageUrl(url); last.code = ''; onCode(r.getText(), 'foto'); }
    catch { feedback(false); toast('Kode belum terbaca. Foto lebih dekat & terang.', true); }
    finally { URL.revokeObjectURL(url); e.target.value = ''; }
  };
  onScan(code => { last.code = ''; onCode(code, 'scanner'); });
  onChange(() => { if (mode === 'stok') renderPicked(); if (mode === 'peta' && $('#res .hp-map')) renderMap(); });
  mountTika({ who: operator, onLink: h => { const [r, a] = h.slice(1).split('/').map(decodeURIComponent); if (r === 'terambil' || r === 'stok') { pickSt.tab = (r === 'terambil' || a === 'keluar') ? 'keluar' : 'stok'; return setMode('stok'); } if (r === 'barang' && a) { setMode('cari'); return showItem(a); } if (r === 'box' && a) { setMode('cari'); return showBox(a); } if ((r === 'ambil' || r === 'simpan') && a) { setMode(r); return beginFlow(a); } if (r === 'ambil' || r === 'simpan' || r === 'hitung') { setMode(r); if (r === 'hitung' && a) showCount(a); } } });
  if (!secure()) camMsg('Kamera langsung butuh HTTPS. Pakai tombol foto untuk memotret kode.');
  const q = new URLSearchParams(location.search), pre = q.get('sku') || q.get('loc');
  if (pre) onCode(pre, 'tautan');
}
main().catch(err => { document.body.insertAdjacentHTML('beforeend', `<p class="hint" style="padding:16px">${esc(err.message)}</p>`); });
