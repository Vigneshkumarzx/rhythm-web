/* RYTHAM shop UI — shared by collections.html and product.html.
   Header counts ([data-count="bag|wish"]), bag + wishlist slide-over drawers ([data-open="bag|wish"]), toast,
   add-to-bag and wishlist helpers. Reads/writes localStorage via rytham-core.js (rytham_cart, rytham_favs). */
(function () {
'use strict';
const R = window.RYTHAM;
const { inr, esc } = R;

const css = `
.rs-scrim{position:fixed;inset:0;z-index:90;background:rgba(11,11,11,.32);opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s}
.rs-scrim.show{opacity:1;visibility:visible;transition:opacity .35s ease}
.rs-drawer{position:fixed;top:0;right:0;bottom:0;z-index:91;width:min(420px,100vw);background:#fff;display:flex;flex-direction:column;
  transform:translateX(100%);visibility:hidden;transition:transform .52s var(--ease-out,cubic-bezier(.22,1,.36,1)),visibility 0s linear .52s;box-shadow:-20px 0 60px rgba(0,0,0,.12);font-family:"Inter",system-ui,sans-serif;color:#0b0b0b}
.rs-drawer.show{transform:none;visibility:visible;transition:transform .52s var(--ease-out,cubic-bezier(.22,1,.36,1)),visibility 0s}
.rs-fly{position:fixed;left:0;top:0;z-index:96;width:96px;height:112px;border-radius:16px;background:#fff;border:1px solid rgba(11,11,11,.08);
  box-shadow:0 18px 42px rgba(11,11,11,.22),0 4px 12px rgba(11,11,11,.08);overflow:hidden;pointer-events:none;will-change:transform,opacity}
.rs-fly img{width:100%;height:100%;display:block;object-fit:contain;padding:10%;background:#fafafa}
.rs-bag-ring{position:fixed;left:0;top:0;z-index:95;width:44px;height:44px;border-radius:999px;border:2px solid #ff5a1f;pointer-events:none;will-change:transform,opacity}
.rs-h{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid rgba(11,11,11,.08)}
.rs-h h2{font-family:"Archivo",sans-serif;font-weight:900;font-size:18px;text-transform:uppercase;letter-spacing:.01em}
.rs-x .ic{width:15px;height:15px}
.rs-x{display:inline-grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#f2f2f2;border:0;font-size:15px;cursor:pointer}
.rs-list{flex:1;overflow:auto;padding:12px 16px}
.rs-empty{padding:48px 12px;text-align:center;color:#6b6b6b;font-size:14px;line-height:1.6}
.rs-empty a{display:inline-flex;margin-top:14px;height:44px;align-items:center;padding:0 20px;border-radius:999px;background:#0b0b0b;color:#fff;font:800 12px/1 "Archivo",sans-serif;text-transform:uppercase;text-decoration:none}
.rs-it{display:grid;grid-template-columns:72px 1fr auto;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid rgba(11,11,11,.06)}
.rs-th{width:72px;height:88px;border-radius:12px;background:#fafafa;display:grid;place-items:center;overflow:hidden;text-decoration:none}
.rs-th .gv{position:relative;width:64px;height:64px}
.rs-th .gv i{position:absolute;inset:0;display:block}
.rs-th .gs{background:url("${R.GARM_URL}") 0 0/320% 212.5% no-repeat}
.rs-th .gv img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0}
.rs-th .gv img.on{opacity:1}
.rs-it h3{font-size:13.5px;font-weight:700;line-height:1.3}
.rs-it h3 a{color:inherit;text-decoration:none}
.rs-it p{font-size:12px;color:#6b6b6b;margin-top:3px}
.rs-q{display:flex;align-items:center;gap:6px;margin-top:8px}
.rs-q button{width:28px;height:28px;border-radius:8px;border:1px solid rgba(11,11,11,.14);background:#fff;font-weight:800;cursor:pointer}
.rs-q .rs-n{display:inline-block;min-width:20px;height:20px;line-height:20px;overflow:hidden;text-align:center;font-weight:700;font-size:13px}
.rs-q .rs-n b{display:block;font-weight:inherit}
.rs-pr{font-weight:800;font-size:14px;text-align:right}
.rs-rm{display:block;margin:8px 0 0 auto;background:none;border:0;font-size:11.5px;color:#6b6b6b;text-decoration:underline;cursor:pointer}
.rs-rm:hover{color:#d93a2b}
.rs-f{padding:16px 20px 20px;border-top:1px solid rgba(11,11,11,.08)}
.rs-sub{display:flex;justify-content:space-between;font-weight:900;font-size:16px}
.rs-note{font-size:11.5px;color:#6b6b6b;margin:4px 0 14px}
.rs-go{display:flex;align-items:center;justify-content:center;height:52px;border-radius:12px;background:#ff5a1f;color:#fff;font:800 13px/1 "Archivo",sans-serif;text-transform:uppercase;letter-spacing:.02em;text-decoration:none}
.rs-go.dis{opacity:.4;pointer-events:none}
.rs-toast{position:fixed;left:50%;bottom:24px;z-index:95;transform:translate(-50%,16px);max-width:calc(100vw - 32px);padding:12px 18px;border-radius:12px;background:#0b0b0b;color:#fff;
  font:600 13px/1.4 "Inter",sans-serif;opacity:0;pointer-events:none;transition:opacity .3s ease,transform .4s cubic-bezier(.2,.8,.2,1);text-align:center}
.rs-toast.show{opacity:1;transform:translate(-50%,0)}
@media (max-width:640px){.rs-toast{bottom:calc(84px + env(safe-area-inset-bottom,0px))}}
`;
const st = document.createElement('style');
st.textContent = css;
document.head.appendChild(st);

const wrap = document.createElement('div');
wrap.innerHTML = `
<div class="rs-scrim" id="rsScrim"></div>
<aside class="rs-drawer" id="rsBag" aria-label="Your bag" aria-hidden="true">
  <div class="rs-h"><h2>Your Bag</h2><button class="rs-x" data-rs-close aria-label="Close"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
  <div class="rs-list" id="rsBagList"></div>
  <div class="rs-f">
    <div class="rs-sub"><span>Subtotal</span><span id="rsSub">₹0</span></div>
    <div class="rs-note">Inclusive of all taxes · Pay by UPI QR (PhonePe / GPay) · Delivery or free store pickup at checkout</div>
    <a class="rs-go" id="rsGo" href="billing.html">Proceed to Buy →</a>
  </div>
</aside>
<aside class="rs-drawer" id="rsWish" aria-label="Wishlist" aria-hidden="true">
  <div class="rs-h"><h2>Wishlist</h2><button class="rs-x" data-rs-close aria-label="Close"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
  <div class="rs-list" id="rsWishList"></div>
</aside>
<div class="rs-toast" id="rsToast" role="status" aria-live="polite"></div>`;
document.body.appendChild(wrap);
const $ = s => document.querySelector(s);

let tT = 0;
function toast(m) { const t = $('#rsToast'); t.textContent = m; t.classList.add('show'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('show'), 2400); }

const catalog = () => R.loadCatalog();
const favs = () => R.store.get(R.KEY.favs, []);
const isFav = id => favs().includes(id);
function toggleFav(id) {
  let a = favs(); const on = !a.includes(id);
  a = on ? a.concat(id) : a.filter(x => x !== id);
  R.store.set(R.KEY.favs, a);
  refresh();
  return on;
}
function stockOf(item) {
  const p = catalog().find(x => x.id === item.id); if (!p) return 0;
  const c = p.colors.find(k => k[0] === item.color); return c ? R.sizeLeft(c, item.size) : 0;
}
/* add one unit of product p in colour index ci and size; returns {ok, msg}.
   opts.hold keeps the header bag count unchanged until flyToBag lands. */
function addToCart(p, ci, size, opts) {
  const c = p.colors[ci];
  if (!c || c[2] <= 0) return { ok: false, msg: 'This colour is out of stock' };
  if (!size) return { ok: false, msg: 'Please select a size' };
  const left = R.sizeLeft(c, size);
  if (left <= 0) return { ok: false, msg: c[0] + ' / ' + size + ' is out of stock' };
  const key = p.id + '|' + c[0] + '|' + size, a = R.cart(), ex = a.find(x => x.key === key);
  if (ex) {
    if (ex.qty >= left) return { ok: false, msg: 'Only ' + left + ' left in ' + c[0] + ' / ' + size };
    ex.qty++;
  } else {
    a.push({ key, id: p.id, name: p.name, category: R.CAT_LABEL[p.cat] || '', color: c[0], hex: c[1], size, price: p.price, qty: 1 });
  }
  R.setCart(a);
  if (opts && opts.hold) holdBag = true;
  refresh();
  return { ok: true, msg: 'Added to bag · ' + p.name + ' · ' + c[0] + ' / ' + size };
}

const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => reduceMQ.matches;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';     /* = --ease-out in rytham-motion.css */
const EASE_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)'; /* = --ease-spring */
const running = new WeakMap();                          /* element -> its current pop, so a new one replaces it */
function play(el, frames, opts) {
  if (!el || still() || !el.animate) return null;
  const prev = running.get(el); if (prev) prev.cancel();
  const a = el.animate(frames, opts);
  running.set(el, a);
  return a;
}
const bagCount = () => R.cart().reduce((s, x) => s + x.qty, 0);
const bagTarget = () => Array.from(document.querySelectorAll('[data-open="bag"]'))
  .find(b => { const r = b.getBoundingClientRect(); return r.width && r.height && r.bottom > 0 && r.top < innerHeight; }) || null;

/* spring-catch bounce on the bag button + expanding accent ring + badge pop */
function bumpBag(target) {
  const b = target || bagTarget();
  play(b, [
    { transform: 'scale(1)', offset: 0 },
    { transform: 'scale(1.2, 0.86) translateY(3px)', offset: 0.28 },
    { transform: 'scale(0.94, 1.08) translateY(-2px)', offset: 0.62 },
    { transform: 'scale(1)', offset: 1 },
  ], { duration: 520, easing: EASE_OUT });
  const n = (b && b.querySelector('[data-count="bag"]')) || document.querySelector('[data-count="bag"]');
  play(n, [
    { transform: 'scale(0.35)', offset: 0 },
    { transform: 'scale(1.28)', offset: 0.6 },
    { transform: 'scale(1)', offset: 1 },
  ], { duration: 440, easing: EASE_SPRING });
  if (b && !still() && document.body.animate) {
    const r = b.getBoundingClientRect();
    if (r.width && r.height) {
      const ring = document.createElement('div');
      ring.className = 'rs-bag-ring';
      ring.setAttribute('aria-hidden', 'true');
      ring.style.left = (r.left + r.width / 2 - 22) + 'px';
      ring.style.top = (r.top + r.height / 2 - 22) + 'px';
      document.body.appendChild(ring);
      const ra = ring.animate([
        { transform: 'scale(0.55)', opacity: 0.7 },
        { transform: 'scale(1.95)', opacity: 0 },
      ], { duration: 520, easing: EASE_OUT, fill: 'forwards' });
      ra.finished.then(() => ring.remove(), () => ring.remove());
    }
  }
}

/* fly a product card clone from sourceEl (or fallbackEl when scrolled offscreen) to the bag along
   a deliberate 3-beat arc (~760ms): lift -> glide -> tuck into bag. Resolves when caught. */
let flight = null, holdBag = false;
function flyToBag(sourceEl, targetEl, fallbackEl) {
  const target = targetEl || bagTarget();
  if (flight) flight.cancel();
  const finish = () => { holdBag = false; writeCounts(); bumpBag(target); };
  if (!sourceEl || !target || still() || !document.body.animate) { finish(); return Promise.resolve(); }
  let originEl = sourceEl;
  let s = originEl.getBoundingClientRect();
  const offscreen = !s.width || !s.height || s.bottom < 40 || s.top > innerHeight - 40;
  if (offscreen && fallbackEl) {
    const fr = fallbackEl.getBoundingClientRect();
    if (fr.width && fr.height) { originEl = fallbackEl; s = fr; }
  }
  const t = target.getBoundingClientRect();
  if (!s.width || !s.height || !t.width || !t.height) { finish(); return Promise.resolve(); }

  const W = 96, H = 112;
  const x0 = s.left + s.width / 2, y0 = s.top + s.height / 2;
  const x2 = t.left + t.width / 2, y2 = t.top + t.height / 2;
  const liftY = Math.max(48, Math.min(y0, y2) - Math.min(160, Math.max(90, Math.abs(y0 - y2) * 0.35)));
  const x1 = x0 + (x2 - x0) * 0.32, y1 = liftY;
  const s0 = originEl === sourceEl ? Math.min(1.35, Math.max(0.85, Math.min(s.width, s.height) * 0.36 / W)) : 0.72;
  const easeInOut = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

  /* gentle recoil on the visible gallery image as the clone lifts out */
  if (originEl === sourceEl) {
    play(sourceEl, [
      { transform: 'scale(1)', offset: 0 },
      { transform: 'scale(0.96)', offset: 0.35 },
      { transform: 'scale(1)', offset: 1 },
    ], { duration: 340, easing: EASE_OUT });
  }

  const frames = [];
  for (let k = 0, N = 28; k <= N; k++) {
    const raw = k / N;
    let x, y, sc, rot, op;
    if (raw <= 0.18) {
      /* Beat 1: soft lift & tilt toward travel direction */
      const p = raw / 0.18;
      const ep = 1 - Math.pow(1 - p, 3);
      x = x0;
      y = y0 - 20 * ep;
      sc = s0 * (0.9 + 0.16 * ep);
      rot = (x2 >= x0 ? -6 : 6) * ep;
      op = Math.min(1, p * 2.2);
    } else {
      /* Beat 2 & 3: smooth Bezier arc into the bag mouth */
      const u = easeInOut((raw - 0.18) / 0.82);
      const v = 1 - u;
      const startY = y0 - 20;
      x = v * v * x0 + 2 * v * u * x1 + u * u * x2;
      y = v * v * startY + 2 * v * u * y1 + u * u * y2;
      sc = s0 * 1.06 + (0.14 - s0 * 1.06) * Math.pow(u, 0.85);
      const tiltDir = x2 >= x0 ? 1 : -1;
      rot = tiltDir * (-6 + 14 * Math.sin(u * Math.PI));
      op = u > 0.78 ? Math.max(0, 1 - (u - 0.78) / 0.22) : 1;
    }
    frames.push({
      offset: raw,
      opacity: op,
      transform: 'translate(' + (x - W / 2).toFixed(1) + 'px,' + (y - H / 2).toFixed(1) + 'px) scale(' + sc.toFixed(3) + ') rotate(' + rot.toFixed(1) + 'deg)',
    });
  }

  const clone = document.createElement('div');
  clone.className = 'rs-fly';
  clone.setAttribute('aria-hidden', 'true');
  const src = sourceEl.currentSrc || sourceEl.src || (sourceEl.querySelector && (sourceEl.querySelector('img') || {}).currentSrc);
  if (src) { const im = new Image(); im.alt = ''; im.src = src; clone.appendChild(im); }
  clone.style.transform = frames[0].transform;
  document.body.appendChild(clone);
  holdBag = true;
  const a = clone.animate(frames, { duration: 760, easing: 'linear', fill: 'forwards' });
  flight = a;
  const cleanup = () => { clone.remove(); if (flight === a) flight = null; };
  return a.finished.then(() => { cleanup(); finish(); }, () => { cleanup(); });
}

function writeCounts() {
  const cat = catalog();
  const n = bagCount();
  const w = favs().filter(id => cat.some(p => p.id === id)).length;
  if (!holdBag) document.querySelectorAll('[data-count="bag"]').forEach(e => { e.textContent = n; e.classList.toggle('zero', !n); });
  document.querySelectorAll('[data-count="wish"]').forEach(e => { e.textContent = w; e.classList.toggle('zero', !w); });
  $('#rsGo').classList.toggle('dis', !n);
}
let quietBag = false; /* set while the bag list is being updated in place */
function refresh() {
  writeCounts();
  if (open === 'bag' && !quietBag) renderBag();
  if (open === 'wish') renderWish();
  document.dispatchEvent(new CustomEvent('rytham:change'));
}

let open = null;
function show(which, highlightKey) {
  close(true);
  open = which;
  const d = which === 'bag' ? $('#rsBag') : $('#rsWish');
  which === 'bag' ? renderBag() : renderWish();
  /* rows follow the drawer in, 50ms apart, capped */
  d.querySelectorAll('.rs-it').forEach((row, k) => {
    const isNew = highlightKey && row.dataset.key === highlightKey;
    play(row,
      isNew
        ? [{ opacity: 0, transform: 'translateX(36px) scale(0.97)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, transform: 'none' }],
      { duration: isNew ? 540 : 460, delay: 140 + Math.min(k, 6) * 50, easing: EASE_OUT, fill: 'backwards' });
  });
  d.classList.add('show'); d.setAttribute('aria-hidden', 'false');
  $('#rsScrim').classList.add('show');
  document.documentElement.style.overflow = 'hidden';
}
function close(keepScrim) {
  document.querySelectorAll('.rs-drawer').forEach(d => { d.classList.remove('show'); d.setAttribute('aria-hidden', 'true'); });
  if (!keepScrim) { $('#rsScrim').classList.remove('show'); document.documentElement.style.overflow = ''; }
  open = null;
}
const link = p => 'product.html?id=' + encodeURIComponent(p.id);
function renderBag() {
  const a = R.cart(), cat = catalog(), list = $('#rsBagList');
  if (!a.length) {
    list.innerHTML = '<div class="rs-empty">Your bag is empty.<br><a href="collections.html">Shop the drop</a></div>';
  } else {
    list.innerHTML = a.map((x, i) => {
      const p = cat.find(q => q.id === x.id);
      return '<div class="rs-it" data-key="' + esc(x.key) + '"><a class="rs-th"' + (p ? ' href="' + link(p) + '"' : '') + '>' + R.garmentHTML() + '</a>' +
        '<div><h3>' + (p ? '<a href="' + link(p) + '">' + esc(x.name) + '</a>' : esc(x.name)) + '</h3><p>' + esc(x.color) + ' · Size ' + esc(x.size) + '</p>' +
        '<div class="rs-q"><button type="button" data-q="-1" aria-label="Decrease quantity">−</button><span class="rs-n" aria-live="polite"><b>' + x.qty + '</b></span><button type="button" data-q="1" aria-label="Increase quantity">+</button></div></div>' +
        '<div><div class="rs-pr">' + inr(x.price * x.qty) + '</div><button type="button" class="rs-rm" data-rm>Remove</button></div></div>';
    }).join('');
    list.querySelectorAll('.rs-it').forEach((row, i) => R.paintGarment(row.querySelector('.gv'), cat.find(q => q.id === a[i].id), a[i].hex));
  }
  writeSub(a);
}
const writeSub = a => { $('#rsSub').textContent = inr(a.reduce((s, x) => s + x.price * x.qty, 0)); };

/* remove a bag row: it slides out, then the rows below glide up (FLIP, transform only) */
function removeRow(row) {
  row.dataset.gone = '1';
  const list = row.parentNode;
  const done = () => {
    const below = [];
    for (let n = row.nextElementSibling; n; n = n.nextElementSibling) below.push([n, n.getBoundingClientRect().top]);
    row.remove();
    below.forEach(([n, y0]) => {
      const dy = y0 - n.getBoundingClientRect().top;
      if (dy) play(n, [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 320, easing: EASE_OUT });
    });
    if (!list.querySelector('.rs-it')) renderBag();
  };
  const a = play(row, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(40px)' }],
    { duration: 220, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
  a ? a.finished.then(done, done) : done();
}
/* roll the quantity number up (more) or down (less) */
function rollQty(row, qty, dir) {
  const b = row.querySelector('.rs-n b');
  b.textContent = qty;
  play(b, [{ transform: 'translateY(' + (dir > 0 ? 100 : -100) + '%)', opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 260, easing: EASE_OUT });
}
function renderWish() {
  const cat = catalog(), ids = favs().filter(id => cat.some(p => p.id === id)), list = $('#rsWishList');
  if (!ids.length) { list.innerHTML = '<div class="rs-empty">Your wishlist is empty.<br>Tap ♥ on any product to save it.<br><a href="collections.html">Explore products</a></div>'; return; }
  list.innerHTML = ids.map(id => {
    const p = cat.find(q => q.id === id);
    return '<div class="rs-it" data-id="' + esc(id) + '"><a class="rs-th" href="' + link(p) + '">' + R.garmentHTML() + '</a>' +
      '<div><h3><a href="' + link(p) + '">' + esc(p.name) + '</a></h3><p>' + (R.CAT_LABEL[p.cat] || '') + ' · ' + inr(p.price) + '</p></div>' +
      '<div><button type="button" class="rs-rm" data-unfav>Remove</button></div></div>';
  }).join('');
  list.querySelectorAll('.rs-it').forEach(row => { const p = cat.find(q => q.id === row.dataset.id); R.paintGarment(row.querySelector('.gv'), p, p.colors[0][1]); });
}
$('#rsBagList').addEventListener('click', e => {
  const row = e.target.closest('.rs-it'); if (!row || row.dataset.gone) return;
  const a = R.cart(), i = a.findIndex(x => x.key === row.dataset.key), x = a[i]; if (!x) return;
  const q = e.target.closest('[data-q]');
  let gone = false;
  if (q) {
    const nq = x.qty + Number(q.dataset.q), max = stockOf(x);
    if (nq > max) { toast(max ? 'Only ' + max + ' left in ' + x.color : x.color + ' is now out of stock'); return; }
    if (nq <= 0) { a.splice(i, 1); gone = true; } else x.qty = nq;
  } else if (e.target.closest('[data-rm]')) { a.splice(i, 1); gone = true; toast('Removed ' + x.name); }
  else return;
  /* write the cart, then update this row in place instead of rebuilding the list */
  R.setCart(a);
  quietBag = true; refresh(); quietBag = false;
  writeSub(a);
  if (gone) removeRow(row);
  else {
    rollQty(row, x.qty, Number(q.dataset.q));
    row.querySelector('.rs-pr').textContent = inr(x.price * x.qty);
  }
  bumpBag();
});
$('#rsWishList').addEventListener('click', e => {
  const row = e.target.closest('.rs-it'); if (!row || !e.target.closest('[data-unfav]')) return;
  toggleFav(row.dataset.id); toast('Removed from wishlist');
});
$('#rsScrim').addEventListener('click', () => close());
document.querySelectorAll('[data-rs-close]').forEach(b => b.addEventListener('click', () => close()));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) close(); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-open]'); if (!b) return;
  e.preventDefault(); show(b.dataset.open);
});
addEventListener('storage', e => { if ([R.KEY.cart, R.KEY.favs, R.KEY.catalog].includes(e.key)) refresh(); });

R.shop = { toast, refresh, show, close, addToCart, toggleFav, isFav, favs, link, flyToBag, bumpBag };
refresh();
})();
