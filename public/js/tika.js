// Tika — asisten gudang Lokatika (tombol mengambang di iPad & HP).
// Jawaban lokal selalu tersedia (offline, dari data Lokatika). Bila server punya ANTHROPIC_API_KEY,
// pertanyaan bebas diteruskan ke AI dengan konteks data gudang.
import { localAnswer, aiStatus, aiAnswer, shouldUseAI, SUGGESTIONS, TIKA } from './assistant.js';
import { esc } from './ui.js';

export const tikaAvatar = (size = 40) => `<svg class="tika-av" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
  <defs><linearGradient id="tkg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d6f50"/><stop offset="1" stop-color="#0a3527"/></linearGradient></defs>
  <rect x="1" y="1" width="46" height="46" rx="14" fill="url(#tkg)"/>
  <path d="M24 11c-5.5 0-10 4.3-10 9.7C14 28 24 37 24 37s10-9 10-16.3C34 15.3 29.5 11 24 11z" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M24 15.2l1.5 3.9 3.9 1.5-3.9 1.5-1.5 3.9-1.5-3.9-3.9-1.5 3.9-1.5z" fill="#e9c46a"/></svg>`;

export function mountTika({ who = () => '', onLink = null } = {}) {
  let aiOn = null, ready = false, chat = [], rec = null;
  const fab = document.createElement('button');
  fab.type = 'button'; fab.className = 'tika-fab'; fab.setAttribute('aria-label', `Tanya ${TIKA.name}`);
  fab.innerHTML = `${tikaAvatar(46)}<span class="tika-fab-t"><b>${TIKA.name}</b><small>Asisten gudang</small></span>`;
  const panel = document.createElement('section');
  panel.className = 'tika-panel'; panel.hidden = true; panel.setAttribute('aria-label', `${TIKA.name}, asisten Lokatika`);
  document.body.append(fab, panel);

  const push = (whoK, html, buttons = []) => {
    chat.push({ who: whoK, html });
    const log = panel.querySelector('.tika-log');
    log.insertAdjacentHTML('beforeend', `<div class="tk-msg ${whoK}">${whoK === 'bot' ? tikaAvatar(28) : ''}<div class="tk-bubble">${html}${buttons.length ? `<div class="tk-acts">${buttons.join('')}</div>` : ''}</div></div>`);
    log.scrollTop = log.scrollHeight;
    return log.lastElementChild;
  };
  async function send(text) {
    panel.querySelector('.tika-chips').hidden = true;
    push('me', esc(text));
    const ans = localAnswer(text) || { intent: 'unknown', html: 'Maaf, Tika belum paham.' };
    if (aiOn && shouldUseAI(ans.intent, text)) {
      const wait = push('bot', '<span class="tk-typing"><i></i><i></i><i></i></span>');
      try {
        const a = await aiAnswer(text, chat.slice(-7, -1).map(m => ({ role: m.who === 'me' ? 'user' : 'assistant', content: m.html.replace(/<[^>]+>/g, ' ') })));
        wait.remove(); chat.pop();
        push('bot', esc(a).replace(/\n/g, '<br>') + (ans.intent !== 'unknown' ? `<div class="tk-local">${ans.html}</div>` : '') + '<small class="tk-tag">Jawaban AI — cocokkan dengan label box.</small>', ans.buttons || []);
        return;
      } catch (err) { wait.remove(); chat.pop(); }
    }
    push('bot', ans.html, ans.buttons || []);
  }
  function build() {
    const name = who() || '';
    panel.innerHTML = `<header class="tika-h">${tikaAvatar(40)}<div><b>${TIKA.name}</b><small id="tika-mode">${aiOn ? 'Asisten gudang · AI aktif' : 'Asisten gudang · mode lokal'}</small></div><button type="button" class="tika-x" aria-label="Tutup"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
      <div class="tika-log"></div>
      <div class="tika-chips">${SUGGESTIONS.map(x => `<button type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <form class="tika-form"><input name="t" autocomplete="off" placeholder="Tanya ${TIKA.name}… mis. di mana SKU-0273" aria-label="Pesan untuk ${TIKA.name}">
        ${('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) ? '<button type="button" class="tika-mic" aria-label="Bicara"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>' : ''}
        <button class="tika-send" aria-label="Kirim"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-2.5-6.5z"/></svg></button></form>`;
    push('bot', `Halo${name ? ' ' + esc(name) : ''}, saya <b>${TIKA.name}</b>, ${TIKA.role}. ${TIKA.intro}`);
    panel.querySelector('.tika-x').onclick = close;
    panel.querySelector('.tika-form').onsubmit = e => { e.preventDefault(); const i = e.target.t; if (i.value.trim()) { send(i.value.trim()); i.value = ''; } };
    panel.querySelectorAll('[data-q]').forEach(b => b.onclick = () => send(b.dataset.q));
    const mic = panel.querySelector('.tika-mic');
    if (mic) mic.onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (rec) { rec.stop(); return; }
      rec = new SR(); rec.lang = 'id-ID'; rec.interimResults = false; mic.classList.add('on');
      rec.onresult = e => { const t = e.results[0][0].transcript; if (t) send(t); };
      rec.onend = () => { mic.classList.remove('on'); rec = null; };
      try { rec.start(); } catch { mic.classList.remove('on'); rec = null; }
    };
    panel.addEventListener('click', e => {
      const a = e.target.closest('a[href^="#"]'); if (!a) return;
      if (onLink) { e.preventDefault(); onLink(a.getAttribute('href')); }
      if (window.innerWidth < 760) close();
    });
    ready = true;
  }
  async function open(text = '') {
    if (aiOn === null) { try { aiOn = !!(await aiStatus()).enabled; } catch { aiOn = false; } }
    if (!ready) build();
    panel.hidden = false; fab.classList.add('hide'); document.body.classList.add('tika-open');
    if (text) send(text); else setTimeout(() => panel.querySelector('.tika-form input')?.focus({ preventScroll: true }), 60);
  }
  function close() { panel.hidden = true; fab.classList.remove('hide'); document.body.classList.remove('tika-open'); }
  fab.onclick = () => open();
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) close(); });
  return { open, close };
}
