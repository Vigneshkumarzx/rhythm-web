/* RYTHAM shop UI — shared by collections.html and product.html.
   Header counts ([data-count="bag|wish"]), bag + wishlist slide-over drawers ([data-open="bag|wish"]), toast,
   add-to-bag and wishlist helpers. Reads/writes localStorage via rytham-core.js (rytham_cart, rytham_favs). */
(function () {
'use strict';
const R = window.RYTHAM;
const { inr, esc } = R;

/* ---------- styles ---------- */
const css = `
.rs-scrim{position:fixed;inset:0;z-index:90;background:rgba(11,11,11,.32);opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s}
.rs-scrim.show{opacity:1;visibility:visible;transition:opacity .35s ease}
.rs-drawer{position:fixed;top:0;right:0;bottom:0;z-index:91;width:min(420px,100vw);background:#fff;display:flex;flex-direction:column;
  transform:translateX(100%);visibility:hidden;transition:transform .45s cubic-bezier(.2,.8,.2,1),visibility 0s linear .45s;box-shadow:-20px 0 60px rgba(0,0,0,.12);font-family:"Inter",system-ui,sans-serif;color:#0b0b0b}
.rs-drawer.show{transform:none;visibility:visible;transition:transform .45s cubic-bezier(.2,.8,.2,1),visibility 0s}
.rs-h{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid rgba(11,11,11,.08)}
.rs-h h2{font-family:"Archivo",sans-serif;font-weight:900;font-size:18px;text-transform:uppercase;letter-spacing:.01em}
.rs-x{width:36px;height:36px;border-radius:50%;background:#f3f1ee;border:0;font-size:15px;cursor:pointer}
.rs-list{flex:1;overflow:auto;padding:12px 16px}
.rs-empty{padding:48px 12px;text-align:center;color:#6f6a63;font-size:14px;line-height:1.6}
.rs-empty a{display:inline-flex;margin-top:14px;height:44px;align-items:center;padding:0 20px;border-radius:999px;background:#0b0b0b;color:#fff;font:800 12px/1 "Archivo",sans-serif;text-transform:uppercase;text-decoration:none}
.rs-it{display:grid;grid-template-columns:72px 1fr auto;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid rgba(11,11,11,.06)}
.rs-th{width:72px;height:88px;border-radius:12px;background:#f7f5f2;display:grid;place-items:center;overflow:hidden;text-decoration:none}
.rs-th .gv{position:relative;width:64px;height:64px}
.rs-th .gv i{position:absolute;inset:0;display:block}
.rs-th .gs{background:url("${R.GARM_URL}") 0 0/320% 212.5% no-repeat}
.rs-th .gv img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0}
.rs-th .gv img.on{opacity:1}
.rs-it h3{font-size:13.5px;font-weight:700;line-height:1.3}
.rs-it h3 a{color:inherit;text-decoration:none}
.rs-it p{font-size:12px;color:#6f6a63;margin-top:3px}
.rs-q{display:flex;align-items:center;gap:6px;margin-top:8px}
.rs-q button{width:28px;height:28px;border-radius:8px;border:1px solid rgba(11,11,11,.14);background:#fff;font-weight:800;cursor:pointer}
.rs-q span{min-width:20px;text-align:center;font-weight:700;font-size:13px}
.rs-pr{font-weight:800;font-size:14px;text-align:right}
.rs-rm{display:block;margin:8px 0 0 auto;background:none;border:0;font-size:11.5px;color:#6f6a63;text-decoration:underline;cursor:pointer}
.rs-rm:hover{color:#d93a2b}
.rs-f{padding:16px 20px 20px;border-top:1px solid rgba(11,11,11,.08)}
.rs-sub{display:flex;justify-content:space-between;font-weight:900;font-size:16px}
.rs-note{font-size:11.5px;color:#6f6a63;margin:4px 0 14px}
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

/* ---------- DOM ---------- */
const wrap = document.createElement('div');
wrap.innerHTML = `
<div class="rs-scrim" id="rsScrim"></div>
<aside class="rs-drawer" id="rsBag" aria-label="Your bag" aria-hidden="true">
  <div class="rs-h"><h2>Your Bag</h2><button class="rs-x" data-rs-close aria-label="Close">✕</button></div>
  <div class="rs-list" id="rsBagList"></div>
  <div class="rs-f">
    <div class="rs-sub"><span>Subtotal</span><span id="rsSub">₹0</span></div>
    <div class="rs-note">Inclusive of all taxes · Delivery or free store pickup at checkout</div>
    <a class="rs-go" id="rsGo" href="billing.html">Proceed to Buy →</a>
  </div>
</aside>
<aside class="rs-drawer" id="rsWish" aria-label="Wishlist" aria-hidden="true">
  <div class="rs-h"><h2>Wishlist</h2><button class="rs-x" data-rs-close aria-label="Close">✕</button></div>
  <div class="rs-list" id="rsWishList"></div>
</aside>
<div class="rs-toast" id="rsToast" role="status" aria-live="polite"></div>`;
document.body.appendChild(wrap);
const $ = s => document.querySelector(s);

/* ---------- toast ---------- */
let tT = 0;
function toast(m) { const t = $('#rsToast'); t.textContent = m; t.classList.add('show'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('show'), 2400); }

/* ---------- data ---------- */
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
  const c = p.colors.find(k => k[0] === item.color); return c ? c[2] : 0;
}
/* add one unit of product p in colour index ci and size; returns {ok, msg} */
function addToCart(p, ci, size) {
  const c = p.colors[ci];
  if (!c || c[2] <= 0) return { ok: false, msg: 'This colour is out of stock' };
  if (!size) return { ok: false, msg: 'Please select a size' };
  const key = p.id + '|' + c[0] + '|' + size, a = R.cart(), ex = a.find(x => x.key === key);
  if (ex) {
    if (ex.qty >= c[2]) return { ok: false, msg: 'Only ' + c[2] + ' left in ' + c[0] };
    ex.qty++;
  } else {
    a.push({ key, id: p.id, name: p.name, category: R.CAT_LABEL[p.cat] || '', color: c[0], hex: c[1], size, price: p.price, qty: 1 });
  }
  R.setCart(a);
  refresh();
  return { ok: true, msg: 'Added to bag · ' + p.name + ' · ' + c[0] + ' / ' + size };
}

/* ---------- counts ---------- */
function refresh() {
  const cat = catalog();
  const n = R.cart().reduce((s, x) => s + x.qty, 0);
  const w = favs().filter(id => cat.some(p => p.id === id)).length;
  document.querySelectorAll('[data-count="bag"]').forEach(e => { e.textContent = n; e.classList.toggle('zero', !n); });
  document.querySelectorAll('[data-count="wish"]').forEach(e => { e.textContent = w; e.classList.toggle('zero', !w); });
  $('#rsGo').classList.toggle('dis', !n);
  if (open === 'bag') renderBag();
  if (open === 'wish') renderWish();
  document.dispatchEvent(new CustomEvent('rytham:change'));
}

/* ---------- drawers ---------- */
let open = null;
function show(which) {
  close(true);
  open = which;
  const d = which === 'bag' ? $('#rsBag') : $('#rsWish');
  which === 'bag' ? renderBag() : renderWish();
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
      return '<div class="rs-it" data-i="' + i + '"><a class="rs-th"' + (p ? ' href="' + link(p) + '"' : '') + '>' + R.garmentHTML() + '</a>' +
        '<div><h3>' + (p ? '<a href="' + link(p) + '">' + esc(x.name) + '</a>' : esc(x.name)) + '</h3><p>' + esc(x.color) + ' · Size ' + esc(x.size) + '</p>' +
        '<div class="rs-q"><button type="button" data-q="-1" aria-label="Decrease quantity">−</button><span>' + x.qty + '</span><button type="button" data-q="1" aria-label="Increase quantity">+</button></div></div>' +
        '<div><div class="rs-pr">' + inr(x.price * x.qty) + '</div><button type="button" class="rs-rm" data-rm>Remove</button></div></div>';
    }).join('');
    list.querySelectorAll('.rs-it').forEach((row, i) => R.paintGarment(row.querySelector('.gv'), cat.find(q => q.id === a[i].id), a[i].hex));
  }
  $('#rsSub').textContent = inr(a.reduce((s, x) => s + x.price * x.qty, 0));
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
  const row = e.target.closest('.rs-it'); if (!row) return;
  const a = R.cart(), i = +row.dataset.i, x = a[i]; if (!x) return;
  const q = e.target.closest('[data-q]');
  if (q) {
    const nq = x.qty + Number(q.dataset.q), max = stockOf(x);
    if (nq > max) { toast(max ? 'Only ' + max + ' left in ' + x.color : x.color + ' is now out of stock'); return; }
    if (nq <= 0) a.splice(i, 1); else x.qty = nq;
  } else if (e.target.closest('[data-rm]')) { a.splice(i, 1); toast('Removed ' + x.name); }
  else return;
  R.setCart(a); refresh();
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

R.shop = { toast, refresh, show, close, addToCart, toggleFav, isFav, favs, link };
refresh();
})();
