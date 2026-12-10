// Bits both pages share: day/night, the paper glow, talking to the API, little pixel heads,
// the name plates over the floor, and the "pull up a chair" character maker.

import { personGrid, personInk, drawGrid, SKIN, HAIR, SHIRT, STYLES, ITEMS, ITEM_NAMES } from './pixels.js';
import { LAMP } from './floor.js';

export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

export function setupChrome() {
  const setLook = (look) => {
    document.documentElement.setAttribute('data-look', look);
    document.querySelectorAll('button[data-look]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === look)));
  };
  setLook(document.documentElement.getAttribute('data-look'));
  document.querySelectorAll('button[data-look]').forEach((b) => b.addEventListener('click', () => { setLook(b.dataset.look); try { localStorage.setItem('bullpen-look', b.dataset.look); } catch {} }));
  const glow = $('.paper-glow');
  if (glow && matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => { glow.style.setProperty('--mx', e.clientX + 'px'); glow.style.setProperty('--my', e.clientY + 'px'); glow.classList.add('on'); }, { passive: true });
  }
}

export async function api(path, { method = 'GET', body, key } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (key) headers['x-desk-key'] = key;
  const res = await fetch('/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let out = null;
  try { out = await res.json(); } catch {}
  if (!res.ok) { const e = new Error((out && out.error) || 'Something went wrong (' + res.status + ').'); e.status = res.status; throw e; }
  return out;
}

export function toast(text, ms = 2600) {
  const t = document.createElement('div');
  document.querySelectorAll('.toast').forEach((x) => x.remove()); // one at a time, the newest wins
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// a pixel head for lists and the desk panel
export function headCanvas(look, size = 34, pose = 'free') {
  const c = document.createElement('canvas');
  c.width = 12; c.height = 12;
  c.style.width = c.style.height = size + 'px';
  const g = c.getContext('2d');
  g.fillStyle = '#2a2d3d'; g.fillRect(0, 0, 12, 12);
  if (look && look.style === 'bot') {
    // the deploy box
    g.fillStyle = '#23263a'; g.fillRect(2, 1, 8, 11);
    for (let r = 0; r < 3; r++) { g.fillStyle = '#5ee6a0'; g.fillRect(3, 2 + r * 3, 1, 1); g.fillStyle = '#32c3b4'; g.fillRect(5, 2 + r * 3, 4, 1); }
    return c;
  }
  drawGrid(g, personGrid(look || {}, pose === 'stuck' ? 'free' : pose).slice(2, 14), personInk(look || {}), 0, 0);
  return c;
}

export const randomLook = () => ({ skin: Math.floor(Math.random() * SKIN.length), hair: Math.floor(Math.random() * HAIR.length), style: STYLES[Math.floor(Math.random() * STYLES.length)], shirt: Math.floor(Math.random() * SHIRT.length), item: ITEMS[Math.floor(Math.random() * (ITEMS.length - 1))] });

// name plates under each desk, in real text so they stay sharp
export function plates(stage, floor, members) {
  let box = stage.querySelector('.plates');
  if (!box) { box = document.createElement('div'); box.className = 'plates'; stage.appendChild(box); }
  const rects = floor.deskRects();
  const html = rects.map((r) => {
    const m = members.find((x) => x.id === r.id);
    if (!m) return '';
    const lc = LAMP[m.status] || '#5b5f73';
    const mini = r.w < 74;
    const label = mini ? m.name.slice(0, 5) : m.name + (m.you ? ' (you)' : '');
    return `<span class="plate${m.you ? ' you' : ''}${mini ? ' mini' : ''}" style="left:${(r.x + r.w / 2).toFixed(1)}px;top:${r.plate.toFixed(1)}px;--lc:${lc}"><i></i>${esc(label)}</span>`;
  }).join('');
  if (box.innerHTML !== html) box.innerHTML = html;
}

// the "pull up a chair" card: your name, your look, your desk thing
export function chairMaker(host, { title, sub, button, extra = '', name = '', look = randomLook(), onSubmit }) {
  const state = { ...look };
  const opts = [
    ['Hair', 'style', STYLES, (v) => v], ['Colour', 'hair', HAIR.map((_, i) => i), (v) => ['black', 'brown', 'auburn', 'blonde', 'red', 'grey', 'blue', 'pink'][v]],
    ['Skin', 'skin', SKIN.map((_, i) => i), (v) => ['1', '2', '3', '4', '5', '6'][v]], ['Shirt', 'shirt', SHIRT.map((_, i) => i), (v) => ['mint', 'sky', 'coral', 'yellow', 'violet', 'navy', 'white', 'green', 'orange'][v]],
    ['On desk', 'item', ITEMS, (v) => ITEM_NAMES[v].replace(/^an? /, '')],
  ];
  host.innerHTML = `<div class="join" role="dialog" aria-modal="true" aria-labelledby="join-t"><form class="glass">
    <h2 id="join-t">${esc(title)}</h2><p class="sub">${esc(sub)}</p>
    ${extra}
    <label class="field">Your name<input name="name" maxlength="24" required autocomplete="given-name" value="${esc(name)}" placeholder="What people call you"></label>
    <div class="maker"><canvas width="22" height="22" aria-label="How you'll look at your desk"></canvas><div class="opts">
      ${opts.map(([label, k], i) => `<div class="opt"><span style="text-align:left;color:var(--muted);font-weight:400">${label}</span><button type="button" data-k="${i}" data-d="-1" aria-label="Previous ${label.toLowerCase()}">‹</button><span data-v="${i}"></span><button type="button" data-k="${i}" data-d="1" aria-label="Next ${label.toLowerCase()}">›</button></div>`).join('')}
    </div></div>
    <p class="err" style="color:var(--stuck);margin:0 0 10px" hidden></p>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" type="submit"><span class="gem"></span>${esc(button)}</button><button class="btn ghost" type="button" data-close>Not now</button></div>
  </form></div>`;
  const cv = host.querySelector('canvas'); const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const draw = () => {
    g.clearRect(0, 0, 22, 22);
    drawGrid(g, personGrid(state, 'free'), { ...personInk(state), M: '#f4f6fb', m: '#c9d0de' }, 2, 6);
    g.fillStyle = '#c08a5a'; g.fillRect(0, 19, 22, 1); g.fillStyle = '#9a6a44'; g.fillRect(0, 20, 22, 2);
    opts.forEach(([, k, list, label], i) => { host.querySelector(`[data-v="${i}"]`).textContent = label(state[k]); });
  };
  host.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
    const [, k, list] = opts[+b.dataset.k];
    const i = list.indexOf(state[k]);
    state[k] = list[(i + +b.dataset.d + list.length) % list.length];
    draw();
  }));
  draw();
  const close = () => { host.innerHTML = ''; };
  host.querySelector('[data-close]').addEventListener('click', close);
  host.querySelector('.join').addEventListener('click', (e) => { if (e.target.classList.contains('join')) close(); });
  const form = host.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const err = form.querySelector('.err'); err.hidden = true;
    try { await onSubmit({ name: form.name.value.trim(), look: { ...state }, form }); }
    catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; }
  });
  setTimeout(() => form.name.focus(), 50);
  return { close };
}
