// Komponen bersama Backoffice, iPad, dan HP: indikator sinkron + chip akun.
import { onStatus, poll } from './store.js';
import { logout, ROLES } from './auth.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 5 ? 'baru saja' : s < 60 ? `${s} dtk lalu` : `${Math.round(s / 60)} mnt lalu`; };

/** Pasang indikator sinkron di elemen. Klik = sinkron sekarang. */
export function mountSync(el, { compact = false } = {}) {
  if (!el) return;
  let st = null;
  const paint = () => {
    if (!st) return;
    let cls = 'ok', label = 'Tersinkron', sub = ago(st.lastSync), title = `Data bersama server · revisi ${st.rev}. Ketuk untuk sinkron sekarang.`;
    if (st.mode !== 'server') { cls = 'warn'; label = 'Mode perangkat'; sub = 'tidak sinkron'; title = st.reason || 'Data hanya tersimpan di perangkat ini.'; }
    else if (st.auth) { cls = 'bad'; label = 'Sesi berakhir'; sub = 'masuk lagi'; title = st.reason; }
    else if (!st.online) { cls = 'bad'; label = 'Offline'; sub = 'mencoba lagi'; title = st.reason || 'Tidak tersambung ke server.'; }
    el.className = `lk-sync ${cls}${compact ? ' compact' : ''}`;
    el.setAttribute('role', 'button'); el.tabIndex = 0; el.title = title; el.setAttribute('aria-label', `${label}, ${sub}`);
    el.innerHTML = `<i aria-hidden="true"></i><b>${label}</b>${compact ? '' : `<small>${esc(sub)}</small>`}`;
  };
  onStatus(s => { st = s; paint(); });
  setInterval(paint, 5000);
  const go = () => { el.classList.add('spin'); poll().finally(() => setTimeout(() => el.classList.remove('spin'), 400)); };
  el.onclick = go; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
}

/** Chip akun dengan menu keluar. loginPage = halaman tujuan setelah keluar. */
export function mountAccount(el, session, { loginPage = 'masuk.html', links = [] } = {}) {
  if (!el || !session) return;
  const name = session.nama || session.user;
  const ini = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  el.className = 'lk-acct';
  el.innerHTML = `<button type="button" class="lk-acct-btn" aria-haspopup="true" aria-expanded="false"><span class="lk-ava">${esc(ini)}</span><span class="lk-acct-txt"><b>${esc(name)}</b><small>${esc(ROLES[session.role] || session.role)}</small></span></button>
    <div class="lk-acct-menu" hidden><p><b>${esc(name)}</b><br><span>${esc(session.user)} · ${esc(ROLES[session.role] || session.role)}</span><br><span>Sesi sampai ${new Date(session.exp).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</span></p>
    ${links.map(([href, t]) => `<a href="${esc(href)}">${esc(t)}</a>`).join('')}<button type="button" class="lk-out">Keluar</button></div>`;
  const btn = el.querySelector('.lk-acct-btn'), menu = el.querySelector('.lk-acct-menu');
  const set = open => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  btn.onclick = e => { e.stopPropagation(); set(menu.hidden); };
  document.addEventListener('click', e => { if (!el.contains(e.target)) set(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') set(false); });
  el.querySelector('.lk-out').onclick = async () => { await logout(); location.replace(loginPage); };
}
