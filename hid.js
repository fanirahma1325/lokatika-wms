// Scanner QR/barcode Bluetooth atau USB (mode keyboard/HID).
// Scanner "mengetik" sangat cepat lalu menekan Enter. Ketikan cepat seperti itu ditangkap di mana pun,
// bahkan saat kursor ada di kolom isian; isi kolom dikembalikan agar kode tidak tercampur ke kolom jumlah.
const FAST_MS = 45;      // jeda antar-karakter scanner; ketikan manusia biasanya > 80 ms
const MIN_LEN = 3;
let buf = '', fast = 0, last = 0, target = null, before = '', listeners = [], lastScan = null, enabled = true;

export function onScan(fn) { listeners.push(fn); }
export function setScannerEnabled(v) { enabled = v; }
export const lastScanned = () => lastScan;

function reset() { buf = ''; fast = 0; target = null; before = ''; }

document.addEventListener('keydown', e => {
  if (!enabled || e.ctrlKey || e.metaKey || e.altKey) return;
  const now = performance.now(), gap = now - last;
  last = now;
  if (e.key === 'Enter' || e.key === 'Tab') {
    const isScan = buf.length >= MIN_LEN && gap < 400 && fast >= buf.length - 2;
    if (isScan && !target?.closest?.('[data-scan-native]')) {
      e.preventDefault(); e.stopPropagation();
      if (target && 'value' in target) target.value = before;   // kembalikan isi kolom
      const code = buf.trim(); lastScan = { code, at: new Date() };
      listeners.forEach(fn => fn(code));
    }
    reset(); return;
  }
  if (e.key.length !== 1) return;
  if (!buf || gap > 300) { reset(); target = document.activeElement; before = target && 'value' in target ? target.value : ''; }
  else if (gap < FAST_MS) fast++;
  buf += e.key;
}, true);
