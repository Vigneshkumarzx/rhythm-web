/* RYTHAM shared core — catalog, storage and the fabric-preserving tint engine.
   Used by every shop page; product data is synced from Firestore by rytham-cloud.js. No external libraries. */
(function (w) {
'use strict';

const WA = '919943307979';

/* ---------- merchant UPI (the one place to change where customers pay) ----------
   upiId: the RYTHAM business VPA that receives payments, e.g. 'heyrytham@ybl'.
   Use a merchant/business VPA: many UPI apps decline pre-filled amounts sent to a personal VPA. */
const UPI_CONFIG = Object.freeze({
  upiId: 'manirathnamtex2238@canara',
  merchantName: 'RYTHAM',
  currency: 'INR',
});
/* ---------- printable bill (invoice.html) ----------
   gstin: leave '' while RYTHAM is not GST-registered → the bill is a plain "Invoice", prices inclusive of all taxes.
   Set it (e.g. '33ABCDE1234F1Z5') to print a "Tax Invoice" with an inclusive GST breakdown at gstRate %
   (CGST + SGST inside Tamil Nadu, IGST outside). Check the rate and HSN with your accountant. */
const BILL_CONFIG = Object.freeze({
  businessName: 'RYTHAM',
  legalName: 'RYTHAM Studio',
  address: ['Manirathanam Tex, Vellananipatti', 'Coimbatore - 641 048, Tamil Nadu'],
  phone: '+91 99433 07979',
  site: 'heyrytham.in',
  gstin: '',
  gstRate: 5,
  hsn: '6109',
  state: 'Tamil Nadu',
  stateCode: '33',
  invoicePrefix: 'RY',
});

/* dynamic UPI intent for the exact payable amount: upi://pay?pa=…&pn=RYTHAM&am=…&cu=INR&tn=Order-<orderId> */
function upiIntent(amount, orderId) {
  const am = (Math.round(Number(amount) * 100) / 100).toFixed(2);
  /* pa stays raw: a VPA is only [a-z0-9._-@], and some UPI apps misread an encoded %40 */
  return 'upi://pay?pa=' + UPI_CONFIG.upiId + '&pn=' + encodeURIComponent(UPI_CONFIG.merchantName) +
    '&am=' + am + '&cu=' + UPI_CONFIG.currency + '&tn=' + encodeURIComponent('Order-' + orderId);
}
const GARM_URL = 'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261104_080719_f5a4cca2-cf42-4957-ab3b-ddec34d2b71a.png&w=2048&q=85';
const MODEL_URL = 'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261104_080717_e02cb856-b812-4c9b-9b86-8a741c7f65eb.png&w=2688&q=85';
const WOMEN_BASE = 'assets/womens-studio.webp';
const STUDIO_MODEL = {
  mens:   { base: 'assets/mens-studio.webp',   fg: 'assets/mens-studio-fg.webp',   ar: 584 / 1283, region: { cx: .50, cy: .48, rx: .58, ry: .31 } },
  womens: { base: 'assets/womens-studio.webp', fg: 'assets/womens-studio-fg.webp', ar: 562 / 1301, region: { cx: .50, cy: .43, rx: .58, ry: .24 } },
};
const WSHEET = {
  src: 'assets/womens-sheet.png', frames: 5, frameW: 524, frameH: 1360, bgW: 5.13, bgH: 1.1176,
  region: { cx: .5, cy: .47, rx: .52, ry: .27 },
};
const WDEMO = { src: WOMEN_BASE, ar: 676 / 1302, region: { cx: .50, cy: .43, rx: .36, ry: .18 } };
/* which sheet pose each garment uses (same order as the men's sheet); admin items can set p.wf */
const WFRAME = { tee: 0, sweat: 1, shirt: 2, hood: 3, ringer: 4 };
const womenFrame = p => (Number.isInteger(p.wf) ? p.wf : (WFRAME[p.wk] != null ? WFRAME[p.wk] : 0));
const KEY = { catalog: 'rytham_catalog', cart: 'rytham_cart', favs: 'rytham_favs', orders: 'rytham_orders', promo: 'rytham_promo' };
const SIZES = { adult: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'], kids: ['4Y', '6Y', '8Y', '10Y'] };
const CAT_LABEL = { mens: "Men's", womens: "Women's", kids: 'Kids' };

const SEED = [
  { id: 'sig-crew', src: 'sprite', name: 'Rytham Signature Crew Tee', cat: 'mens', price: 1199, mrp: 1499,
    fabric: '220 GSM combed cotton jersey · Regular fit · Machine wash cold, dry in shade',
    sizes: ['S', 'M', 'L', 'XL'], g: [1.14, 3.06], m: .37, t: 'tee', wk: 'tee', base: '#f4f2ee',
    colors: [['Bone White', '#f4f2ee', 14], ['Ash Grey', '#c9c7c2', 8], ['Charcoal', '#3b3c3f', 4], ['Hot Orange', '#ff5a1f', 6]] },
  { id: 'linen-over', src: 'sprite', name: 'Coimbatore Linen Overshirt', cat: 'mens', price: 2499, mrp: 2999,
    fabric: 'Pure linen, garment-washed · Relaxed fit · Gentle wash, warm iron',
    sizes: ['S', 'M', 'L', 'XL'], g: [98.2, 3.33], m: 49.86, t: 'shirt', wk: 'shirt', base: '#f7f6f1',
    colors: [['Pure White', '#f7f6f1', 11], ['Sand', '#d9ccb4', 5], ['Sky Mist', '#bcd0e2', 3], ['Olive', '#717556', 0]] },
  { id: 'atelier-fleece', src: 'sprite', name: 'Atelier Fleece Sweatshirt', cat: 'womens', price: 2299, mrp: 2699,
    fabric: '320 GSM brushed-back fleece · Boxy fit · Wash inside out',
    sizes: ['XS', 'S', 'M', 'L', 'XL'], g: [49.7, 1.39], m: 25.0, t: 'long', wk: 'sweat', base: '#f6f4ef',
    colors: [['Cream', '#f6f4ef', 9], ['Warm Oat', '#ddd3c2', 7], ['Sage', '#b9c2ae', 4], ['Blush', '#e8c5c1', 2]] },
  { id: 'vel-hoodie', src: 'sprite', name: 'Vellanapatti Heavy Hoodie', cat: 'womens', price: 2899, mrp: 3499,
    fabric: '400 GSM heavyweight cotton fleece · Oversized fit · Cold wash, do not tumble dry',
    sizes: ['XS', 'S', 'M', 'L', 'XL'], g: [1.14, 93.3], m: 74.77, t: 'hood', wk: 'hood', base: '#a9a9a8', grey: true,
    colors: [['Heather Grey', '#a9a9a8', 6], ['Bone', '#e6e1d6', 12], ['Forest', '#33463a', 3], ['Obsidian', '#1f1f21', 5]] },
];

/* anchors for uploaded garments on the studio models (% of figure box): neck centre x, collar y, torso shoulder width */
const ANCHOR = {
  womens: { nx: 50.0,  cy: 25.2, sw: 57.5, ar: 562 / 1301 },
  mens:   { nx: 50.0,  cy: 23.0, sw: 56.0, ar: 584 / 1283 },
};
/* uploaded garment placement per model: widthPct = % of shoulder width, topPct = offset from collar in % of figure height */
function placeCustom(model, p) {
  const a = ANCHOR[model] || ANCHOR.womens;
  const rawTop = model === 'womens' && Number.isFinite(Number(p && p.topPctW)) ? Number(p.topPctW) : Number(p && p.topPct);
  const rawWidth = model === 'womens' && Number.isFinite(Number(p && p.widthPctW)) ? Number(p.widthPctW) : Number(p && p.widthPct);
  const topPct = Number.isFinite(rawTop) ? rawTop : -2;
  const widthPct = Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 150;
  const wd = a.sw * widthPct / 100;
  return { left: a.nx - wd / 2, top: a.cy + topPct, width: wd };
}
/* garment regions on a men's sprite frame — collar points below the neckline; pixel mask rejects skin/dark */
const REGION = {
  tee:   [[-3,29.5],[33,28.8],[50,30],[67,28.8],[103,29.5],[103,57],[86,58],[86,77],[14,77],[14,58],[-3,57]],
  long:  [[-3,30.5],[31,29.5],[50,31],[69,29.5],[103,30.5],[103,79],[-3,79]],
  shirt: [[-3,29],[34,27.8],[50,29.5],[66,27.8],[103,29],[103,79],[-3,79]],
  hood:  [[-3,31],[22,27],[33,25],[50,26.5],[67,25],[78,27],[103,31],[103,73.5],[-3,73.5]],
};
const frameOf = p => Math.round((Number(p.m) || 0) / 25);   /* 5 frames → exact frame index */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};
const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const hexOk = h => /^#[0-9a-f]{6}$/i.test(String(h || ''));

function normalize(p) {
  const q = Object.assign({}, p);
  q.id = q.id || uid();
  q.src = q.src === 'custom' ? 'custom' : 'sprite';
  q.cat = ['mens', 'womens', 'kids'].includes(q.cat) ? q.cat : 'mens';
  q.name = String(q.name || 'Untitled garment');
  q.price = Math.max(0, Math.round(Number(q.price) || 0));
  q.mrp = Math.max(0, Math.round(Number(q.mrp) || 0));
  q.fabric = String(q.fabric || '');
  q.colors = (Array.isArray(q.colors) ? q.colors : [])
    .filter(c => Array.isArray(c) && c[0] && hexOk(c[1]))
    .map(c => {
      const o = [String(c[0]), String(c[1]).toLowerCase(), Math.max(0, Math.round(Number(c[2]) || 0))];
      if (c[3] && typeof c[3] === 'object') o.push(Object.fromEntries(Object.entries(c[3]).map(([s, n]) => [s, Math.max(0, Math.round(Number(n) || 0))])));
      return o;
    });
  if (!q.colors.length) q.colors = [['Default', '#f4f2ee', 0]];
  const allowed = q.cat === 'kids' ? SIZES.kids : SIZES.adult;
  q.sizes = (Array.isArray(q.sizes) ? q.sizes : []).filter(s => allowed.includes(s));
  if (!q.sizes.length) q.sizes = q.cat === 'kids' ? ['6Y'] : ['M'];
  q.topPct = Number.isFinite(Number(q.topPct)) ? Number(q.topPct) : -2;
  q.widthPct = Number.isFinite(Number(q.widthPct)) ? Number(q.widthPct) : 150;
  q.topPctW = Number.isFinite(Number(q.topPctW)) ? Number(q.topPctW) : q.topPct;
  q.widthPctW = Number.isFinite(Number(q.widthPctW)) ? Number(q.widthPctW) : q.widthPct;
  if (q.src === 'custom') {
    q.base = q.colors[0][1];
  } else {
    q.base = hexOk(q.base) ? q.base.toLowerCase() : q.colors[0][1];
  }
  if (p.tryonMensUrl) q.tryonMensUrl = String(p.tryonMensUrl);
  if (p.tryonWomensUrl) q.tryonWomensUrl = String(p.tryonWomensUrl);
  q.rev = q.rev || 1;
  return q;
}
const seedCatalog = () => SEED.map(normalize);
/* catalog = local cache of Firestore `products` (written by rytham-cloud.js as {cloud:true, products}).
   Before the first cloud sync on a device, pages wait via whenCatalog(); the try-on falls back to the studio seed. */
function loadCatalog() {
  const v = store.get(KEY.catalog, null);
  const list = v && Array.isArray(v.products) ? v.products : null;
  if (v && v.cloud && list) return list.map(normalize);
  if (!list || !list.length) return seedCatalog();
  return list.map(normalize);
}
const catalogCached = () => { const v = store.get(KEY.catalog, null); return !!(v && v.cloud && Array.isArray(v.products)); };
let catalogFresh = false;
document.addEventListener('rytham:catalog', () => { catalogFresh = true; });
/* run fn once products are available (cached or first live snapshot); onErr if the store can't be reached */
function whenCatalog(fn, onErr) {
  if (catalogCached()) { fn(); return; }
  let done = false;
  const ok = () => { if (done) return; done = true; fn(); };
  const bad = e => { if (done) return; done = true; (onErr || fn)(e && e.detail); };
  document.addEventListener('rytham:catalog', ok, { once: true });
  document.addEventListener('rytham:catalog-error', bad, { once: true });
}
/* run fn(RC) once rytham-cloud.js (ES module) has loaded */
function onCloud(fn) { if (w.RC) fn(w.RC); else document.addEventListener('rc:ready', () => fn(w.RC), { once: true }); }
/* Cloudinary delivery transform (auto format/quality, capped width); other URLs untouched */
function cdn(u, wd) {
  u = String(u || '');
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(u) || /\/upload\/[a-z]_[^/]*\//.test(u)) return u;
  return u.replace('/image/upload/', '/image/upload/f_auto,q_auto,c_limit,w_' + (wd || 1000) + '/');
}
function saveCatalog(list) {
  return store.set(KEY.catalog, { v: 1, updated: Date.now(), products: list.map(normalize) });
}
const tintOn = (p, hex) => String(hex).toLowerCase() !== String(p.base).toLowerCase();
const colorIndex = (p, key) => {
  const k = String(key).toLowerCase();
  const i = p.colors.findIndex(c => c[0].toLowerCase() === k || c[1] === k);
  return i < 0 ? 0 : i;
};

/* ================= fabric-preserving tint engine =================
   Each product/colour is rendered ONCE into an offscreen canvas (luminance-mapped so folds, seams and
   drawstrings stay visible), encoded to a blob URL and cached in a Map. Colour clicks only swap a cached URL. */
const VAR = new Map(), READY = new Map(), IMGS = new Map();
function loadImg(src) {
  if (IMGS.has(src)) return IMGS.get(src);
  const pr = new Promise((res, rej) => {
    const im = new Image();
    if (!/^(data|blob):/.test(src)) im.crossOrigin = 'anonymous';
    im.onload = () => res(im); im.onerror = rej; im.src = src;
  });
  IMGS.set(src, pr);
  return pr;
}
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function tintPixels(d, mask, hex) {
  const [cr, cg, cb] = hexRgb(hex), n = mask.length;
  let sum = 0, cnt = 0;
  for (let i = 0; i < n; i++) if (mask[i] > .5) { const j = i * 4; sum += .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2]; cnt++; }
  const Lb = cnt ? sum / cnt : 200;
  const Lt = .299 * cr + .587 * cg + .114 * cb, dark = Lt < 110;
  /* fold contrast: dark colours need more; near-whites keep the fabric's natural shading (no grey cast) */
  const C = dark ? 2.1 : Lt > 205 ? 1.0 : 1.6, ADD = dark ? 34 : Lt > 205 ? 4 : 12;
  for (let i = 0; i < n; i++) {
    const m = mask[i]; if (m <= 0) continue;
    const j = i * 4, L = .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2];
    const k = Math.max(0, 1 + (L / Lb - 1) * C), add = (k - 1) * ADD;
    d[j]     += (clamp(cr * k + add, 0, 255) - d[j]) * m;
    d[j + 1] += (clamp(cg * k + add, 0, 255) - d[j + 1]) * m;
    d[j + 2] += (clamp(cb * k + add, 0, 255) - d[j + 2]) * m;
  }
}
const toURL = cv => new Promise(res => cv.toBlob(b => res(URL.createObjectURL(b)), 'image/webp', .92));
const vkey = (p, ci, kind) => p.id + '|' + p.rev + '|' + p.colors[ci][1] + '|' + kind;
/* does ./assets/womens-sheet.png exist? (probed once) */
let sheetProbe = null;
function hasWomenSheet() {
  if (!sheetProbe) sheetProbe = loadImg(WSHEET.src).then(() => true, () => false);
  return sheetProbe;
}
/* recolour only the soft outfit region: feathered ellipse × not-skin × not-dark (hair, bag, jeans) */
function recolorRegion(x, W, H, reg, hex, lo, hi) {
  /* work only inside the ellipse's bounding box (~¼ of the figure) so it never stalls the main thread */
  const x0 = Math.max(0, Math.floor((reg.cx - reg.rx) * W)), x1 = Math.min(W, Math.ceil((reg.cx + reg.rx) * W));
  const y0 = Math.max(0, Math.floor((reg.cy - reg.ry) * H)), y1 = Math.min(H, Math.ceil((reg.cy + reg.ry) * H));
  const bw = x1 - x0, bh = y1 - y0;
  if (bw <= 0 || bh <= 0) return;
  const img = x.getImageData(x0, y0, bw, bh), d = img.data, mask = new Float32Array(bw * bh);
  const irx = 1 / (reg.rx * W), iry = 1 / (reg.ry * H), cx = reg.cx * W, cy = reg.cy * H;
  for (let py = 0; py < bh; py++) {
    const dy = (y0 + py - cy) * iry, dy2 = dy * dy;
    if (dy2 >= 1) continue;
    for (let px = 0; px < bw; px++) {
      const dx = (x0 + px - cx) * irx, d2 = dx * dx + dy2;
      if (d2 >= 1) continue;
      const q = py * bw + px, j = q * 4, a = d[j + 3];
      if (!a) continue;
      const r = d[j], g = d[j + 1], b = d[j + 2], mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = mx ? (mx - mn) / mx : 0;
      if (sat >= .26) continue;                                   /* skin / saturated */
      const L = .299 * r + .587 * g + .114 * b;
      if (L <= lo) continue;                                      /* hair, bag, jeans */
      const feather = d2 > .81 ? 1 - sstep(.9, 1, Math.sqrt(d2)) : 1;   /* soft edge, covers full collar/sleeves/hem */
      mask[q] = feather * a / 255 * (1 - sstep(.14, .24, sat)) * sstep(lo, hi, L);
    }
  }
  tintPixels(d, mask, hex);
  x.putImageData(img, x0, y0);
}
/* Detect whether an uploaded garment image is a transparent cutout, a white-BG flat-lay, or an opaque lifestyle photo */
function inspectGarmentEdge(garm) {
  const sw = Math.min(180, garm.naturalWidth), sh = Math.min(180, garm.naturalHeight);
  const tc = document.createElement('canvas'); tc.width = sw; tc.height = sh;
  const tx = tc.getContext('2d', { willReadFrequently: true });
  tx.drawImage(garm, 0, 0, sw, sh);
  const d = tx.getImageData(0, 0, sw, sh).data;
  let trans = 0, white = 0, edgeN = 0;
  const check = (x, y) => {
    const j = (y * sw + x) * 4;
    edgeN++;
    if (d[j + 3] < 128) { trans++; return; }
    const mn = Math.min(d[j], d[j + 1], d[j + 2]), mx = Math.max(d[j], d[j + 1], d[j + 2]);
    if (mn >= 232 && (mx - mn) <= 16) white++;
  };
  for (let x = 0; x < sw; x += 2) { check(x, 0); check(x, sh - 1); }
  for (let y = 0; y < sh; y += 2) { check(0, y); check(sw - 1, y); }
  const mode = trans / edgeN >= 0.15 ? 'cutout' : white / edgeN >= 0.72 ? 'whitebg' : 'photo';
  /* Sample dominant non-neutral torso color if image is a full lifestyle photo */
  let sr = 0, sg = 0, sb = 0, sc = 0;
  if (mode === 'photo') {
    for (let y = Math.floor(sh * .30); y < Math.floor(sh * .52); y += 2) {
      for (let x = Math.floor(sw * .38); x < Math.floor(sw * .62); x += 2) {
        const j = (y * sw + x) * 4, r = d[j], g = d[j + 1], b = d[j + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if ((mx - mn) > 22 || mx < 75) { sr += r; sg += g; sb += b; sc++; }
      }
    }
  }
  const toHex = n => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');
  const sampleHex = sc > 20 ? '#' + toHex(sr / sc) + toHex(sg / sc) + toHex(sb / sc) : null;
  return { mode, sampleHex };
}

/* Flood-fill strip near-white studio background from edges of an un-cutout flat-lay photo */
function stripWhiteBg(gd, W, H, gx, gy, gw, gh) {
  const x0 = Math.max(0, gx), x1 = Math.min(W - 1, gx + gw - 1);
  const y0 = Math.max(0, gy), y1 = Math.min(H - 1, gy + gh - 1);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (bw <= 2 || bh <= 2) return;
  const seen = new Uint8Array(bw * bh), stack = [];
  const push = (lx, ly) => {
    if (lx < 0 || lx >= bw || ly < 0 || ly >= bh) return;
    const k = ly * bw + lx;
    if (seen[k]) return;
    const j = ((y0 + ly) * W + (x0 + lx)) * 4;
    if (!gd[j + 3]) { seen[k] = 1; stack.push(k); return; }
    const mn = Math.min(gd[j], gd[j + 1], gd[j + 2]), mx = Math.max(gd[j], gd[j + 1], gd[j + 2]);
    if (mn >= 228 && (mx - mn) <= 20) { seen[k] = 1; gd[j + 3] = 0; stack.push(k); }
  };
  for (let lx = 0; lx < bw; lx++) { push(lx, 0); push(lx, bh - 1); }
  for (let ly = 0; ly < bh; ly++) { push(0, ly); push(bw - 1, ly); }
  while (stack.length) {
    const k = stack.pop(), lx = k % bw, ly = (k / bw) | 0;
    push(lx - 1, ly); push(lx + 1, ly); push(lx, ly - 1); push(lx, ly + 1);
  }
}

/* Trim transparent padding & optional white BG from a flat-lay garment image, and return tight canvas + dominant color */
function prepareFlatGarment(garm, stripWhite) {
  const w = garm.naturalWidth, h = garm.naturalHeight;
  const tc = document.createElement('canvas'); tc.width = w; tc.height = h;
  const tx = tc.getContext('2d', { willReadFrequently: true });
  tx.imageSmoothingQuality = 'high';
  tx.drawImage(garm, 0, 0, w, h);
  const img = tx.getImageData(0, 0, w, h), d = img.data;
  if (stripWhite) {
    stripWhiteBg(d, w, h, 0, 0, w, h);
    tx.putImageData(img, 0, 0);
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  let sr = 0, sg = 0, sb = 0, sc = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 4;
      if (d[j + 3] > 20) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (d[j + 3] > 200 && x > w * .30 && x < w * .70 && y > h * .25 && y < h * .70) {
          sr += d[j]; sg += d[j + 1]; sb += d[j + 2]; sc++;
        }
      }
    }
  }
  if (x1 <= x0 || y1 <= y0) return { canvas: tc, domHex: null };
  const tw = x1 - x0 + 1, th = y1 - y0 + 1;
  const out = document.createElement('canvas'); out.width = tw; out.height = th;
  const ox = out.getContext('2d'); ox.imageSmoothingQuality = 'high';
  ox.drawImage(tc, x0, y0, tw, th, 0, 0, tw, th);
  const toHex = n => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');
  const domHex = sc > 20 ? '#' + toHex(sr / sc) + toHex(sg / sc) + toHex(sb / sc) : null;
  return { canvas: out, domHex };
}

/* Composite any flat garment image onto the realistic Men's or Women's studio model with cloth-fold shading & neck occlusion */
function compositeOnModel(modelKind, garmSrc, p, swatchHex) {
  const m = STUDIO_MODEL[modelKind] || STUDIO_MODEL.mens;
  return Promise.all([loadImg(m.base), loadImg(m.fg), loadImg(garmSrc)]).then(([base, fg, garm]) => {
    const W = base.naturalWidth, H = base.naturalHeight;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(base, 0, 0, W, H);

    const edge = inspectGarmentEdge(garm);
    if (edge.mode === 'photo') {
      /* Opaque lifestyle photo fallback: tint the studio model's whole white tee cleanly rather than pasting a wall rectangle */
      const nm = String(p && p.name || '').toLowerCase();
      const nameHex = /\bblack\b|\bnoir\b/.test(nm) ? '#222225' : /\borange\b/.test(nm) ? '#ff7a1f' : /\bnavy\b/.test(nm) ? '#1f2c44' : null;
      const targetHex = (swatchHex && swatchHex !== '#f4f2ee' && swatchHex !== '#ffffff') ? swatchHex : (nameHex || edge.sampleHex || swatchHex || '#2b2b2e');
      recolorRegion(x, W, H, m.region, targetHex, 120, 152);
      x.drawImage(fg, 0, 0, W, H);
      return toURL(cv);
    }

    /* Capture original white-tee luminance folds BEFORE pre-tinting exposed sleeves/collar */
    const origBase = x.getImageData(0, 0, W, H).data;
    const prep = prepareFlatGarment(garm, edge.mode === 'whitebg');
    const preTintHex = prep.domHex || swatchHex;
    if (preTintHex && preTintHex !== '#ffffff' && preTintHex !== '#f4f2ee') {
      recolorRegion(x, W, H, m.region, preTintHex, 120, 152);
    }

    const baseImg = x.getImageData(0, 0, W, H), bd = baseImg.data;
    const pl = placeCustom(modelKind, p);
    const gx = Math.round(pl.left / 100 * W);
    const gy = Math.round(pl.top / 100 * H);
    const gw = Math.max(1, Math.round(pl.width / 100 * W));
    const gh = Math.max(1, Math.round(gw * (prep.canvas.height / Math.max(1, prep.canvas.width))));

    const gc = document.createElement('canvas'); gc.width = W; gc.height = H;
    const gxCtx = gc.getContext('2d', { willReadFrequently: true });
    gxCtx.imageSmoothingQuality = 'high';
    gxCtx.drawImage(prep.canvas, gx, gy, gw, gh);
    const gd = gxCtx.getImageData(0, 0, W, H).data;

    const x0 = Math.max(0, gx), x1 = Math.min(W, gx + gw);
    const y0 = Math.max(0, gy), y1 = Math.min(H, gy + gh);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const j = (py * W + px) * 4;
        const ga = gd[j + 3];
        if (!ga) continue;
        const a = ga / 255;
        const oba = origBase[j + 3], ba = bd[j + 3];
        let gr = gd[j], gg = gd[j + 1], gb = gd[j + 2];
        if (oba > 120) {
          const br = origBase[j], bg = origBase[j + 1], bb = origBase[j + 2];
          const bmx = Math.max(br, bg, bb), bmn = Math.min(br, bg, bb);
          const bsat = bmx ? (bmx - bmn) / bmx : 0;
          const Lb = .299 * br + .587 * bg + .114 * bb;
          if (bsat < .18 && Lb > 145) {
            const Lg = .299 * gr + .587 * gg + .114 * gb;
            const fold = clamp(.84 + (Lb - 228) / 115, .78, 1.03);
            const eff = 1 - (1 - fold) * (.45 + .55 * (Lg / 255));
            gr = clamp(gr * eff, 0, 255);
            gg = clamp(gg * eff, 0, 255);
            gb = clamp(gb * eff, 0, 255);
          }
        }
        if (ba === 0) {
          bd[j] = gr; bd[j + 1] = gg; bd[j + 2] = gb; bd[j + 3] = ga;
        } else {
          const inv = 1 - a;
          bd[j]     = clamp(bd[j] * inv + gr * a, 0, 255);
          bd[j + 1] = clamp(bd[j + 1] * inv + gg * a, 0, 255);
          bd[j + 2] = clamp(bd[j + 2] * inv + gb * a, 0, 255);
          bd[j + 3] = Math.max(ba, ga);
        }
      }
    }
    x.putImageData(baseImg, 0, 0);
    x.drawImage(fg, 0, 0, W, H);
    return toURL(cv);
  });
}

function readyUrl(p, ci, kind) { return READY.get(vkey(p, ci, kind)) || null; }
function variant(p, ci, kind) {
  const key = vkey(p, ci, kind);
  if (VAR.has(key)) return VAR.get(key);
  const hex = p.colors[ci][1], tint = tintOn(p, hex);
  let job;
  if (kind === 'w' || kind === 'm') {
    const modelKind = kind === 'w' ? 'womens' : 'mens';
    const aiUrl = kind === 'w' ? p.tryonWomensUrl : p.tryonMensUrl;
    if (aiUrl) {
      job = !tint ? Promise.resolve(aiUrl) : loadImg(aiUrl).then(im => {
        const W = im.naturalWidth, H = im.naturalHeight;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const x = cv.getContext('2d', { willReadFrequently: true });
        x.drawImage(im, 0, 0, W, H);
        recolorRegion(x, W, H, STUDIO_MODEL[modelKind].region, hex, 70, 125);
        return toURL(cv);
      });
    } else {
      const gJob = (p.src === 'custom' && !tint)
        ? Promise.resolve(p.img)
        : Promise.resolve(readyUrl(p, ci, 'g')).then(u => u || variant(p, ci, 'g'));
      job = gJob.then(gUrl => compositeOnModel(modelKind, gUrl, p, hex));
    }
  } else if (p.src === 'custom') {
    job = tint ? loadImg(p.img).then(im => {
      const sc = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight));
      const W = Math.max(1, Math.round(im.naturalWidth * sc)), H = Math.max(1, Math.round(im.naturalHeight * sc));
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x = cv.getContext('2d', { willReadFrequently: true });
      x.drawImage(im, 0, 0, W, H);
      const img = x.getImageData(0, 0, W, H), d = img.data, mask = new Float32Array(W * H);
      let s = 0, c = 0;
      for (let q = 0; q < mask.length; q++) { const j = q * 4; if (d[j + 3] > 128) { s += .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2]; c++; } }
      const darkBase = c && s / c < 90;
      for (let q = 0; q < mask.length; q++) {
        const j = q * 4, L = .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2];
        mask[q] = d[j + 3] / 255 * (darkBase ? 1 : sstep(40, 85, L));   /* keep dark prints/trims on light garments */
      }
      tintPixels(d, mask, hex);
      x.putImageData(img, 0, 0);
      return toURL(cv);
    }) : Promise.resolve(p.img);
  } else {
    job = loadImg(GARM_URL).then(sheet => {
      const cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true });
      const sc = sheet.naturalWidth / 2048, sz = 640 * sc;
      cv.width = cv.height = 640;
      x.drawImage(sheet, p.g[0] * 14.08 * sc, p.g[1] * 7.2 * sc, sz, sz, 0, 0, 640, 640);
      if (tint) {
        const img = x.getImageData(0, 0, 640, 640), d = img.data, mask = new Float32Array(640 * 640);
        for (let q = 0; q < mask.length; q++) {
          const j = q * 4, L = .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2];
          mask[q] = d[j + 3] / 255 * sstep(55, 105, L);        /* keep black ringer trim black */
        }
        tintPixels(d, mask, hex);
        x.putImageData(img, 0, 0);
      }
      return toURL(cv);
    });
  }
  job = job.then(url => { READY.set(key, url); return url; }, err => { VAR.delete(key); throw err; });
  VAR.set(key, job);
  return job;
}
/* idle-time cache warmer */
/* genuine idle time only (animations always win); safety timeout so the cache still fills eventually */
const idle = w.requestIdleCallback ? cb => requestIdleCallback(cb, { timeout: 2500 }) : cb => setTimeout(cb, 120);
function warm(list, firstId) {
  const q = [];
  const ordered = list.slice().sort((a, b) => (a.id === firstId ? -1 : b.id === firstId ? 1 : 0));
  ordered.forEach(p => p.colors.forEach((c, ci) => {
    if (p.src !== 'custom' || tintOn(p, c[1])) q.push([p, ci, 'g']);
    if (p.modelImg || !hasModelShot(p)) return;
    if (p.cat === 'womens') q.push([p, ci, 'w']);
    else if (p.cat === 'mens') q.push([p, ci, 'm']);
  }));
  const run = () => { const t = q.shift(); if (!t) return; variant(t[0], t[1], t[2]).catch(() => {}).finally(() => idle(run)); };
  idle(run);
}

/* garment thumbnail: <div class="gv"><i class="gs"></i><img></div> */
const garmentHTML = () => '<div class="gv"><i class="gs"></i><img alt=""></div>';
function paintGarment(gv, p, hex) {
  if (!gv) return;
  const gs = gv.querySelector('.gs'), im = gv.querySelector('img');
  if (!p) { gs.style.display = 'none'; im.classList.remove('on'); return; }
  const ci = colorIndex(p, hex), key = vkey(p, ci, 'g');
  gv.dataset.want = key;
  gv.classList.toggle('custom', p.src === 'custom');
  if (p.src === 'sprite') {
    gs.style.display = '';
    gs.style.backgroundPosition = p.g[0] + '% ' + p.g[1] + '%';
    if (!tintOn(p, p.colors[ci][1])) { im.classList.remove('on'); return; }
  } else gs.style.display = 'none';
  const url = READY.get(key) || (p.src === 'custom' && !tintOn(p, p.colors[ci][1]) ? p.img : null);
  if (url) { if (im.getAttribute('src') !== url) im.src = url; im.classList.add('on'); return; }
  if (p.src === 'sprite') im.classList.remove('on');
  variant(p, ci, 'g').then(u => { if (gv.dataset.want === key) { im.src = u; im.classList.add('on'); } }).catch(() => {});
}

const cart = () => store.get(KEY.cart, []).filter(x => x && x.id && Number.isInteger(x.qty) && x.qty > 0);
const setCart = a => store.set(KEY.cart, a);
const orders = () => store.get(KEY.orders, []);
const setOrders = a => store.set(KEY.orders, a);
/* deduct sold quantities from the catalog (per product + colour); returns the updated list */
function deductStock(items) {
  const list = loadCatalog();
  items.forEach(it => {
    const p = list.find(x => x.id === it.id); if (!p) return;
    const ci = p.colors.findIndex(c => c[0] === it.color);
    if (ci < 0) return;
    const c = p.colors[ci];
    c[2] = Math.max(0, c[2] - it.qty);
    if (c[3] && it.size in c[3]) c[3][it.size] = Math.max(0, c[3][it.size] - it.qty);
  });
  saveCatalog(list);
  return list;
}
/* pieces left of colour c ([name, hex, stock, sizeStock?]) in one size; colours without per-size stock share their total */
const sizeLeft = (c, size) => (c && c[3] ? Math.max(0, Number(c[3][size]) || 0) : Math.max(0, Number(c && c[2]) || 0));
/* the largest order firestore.rules can check: lines per order, colours of any one product, and lines of a
   product bought in more than one colour.
   Raise these only after tests/rules.test.mjs passes with the new numbers. */
const BAG_LIMIT = { lines: 7, colours: 2, mixed: 5 };
/* what to change when a bag is over the limit, or '' */
function bagTooBig(bag) {
  if (bag.length > BAG_LIMIT.lines) return 'One order can hold ' + BAG_LIMIT.lines + ' different items and yours has ' + bag.length + '. Remove ' + (bag.length - BAG_LIMIT.lines) + ' and place a second order for the rest.';
  const colours = new Map(), lines = new Map();
  for (const x of bag) {
    lines.set(x.id, (lines.get(x.id) || 0) + 1);
    const set = colours.get(x.id) || new Set();
    colours.set(x.id, set.add(x.color));
    if (set.size > BAG_LIMIT.colours) return 'One order can hold ' + BAG_LIMIT.colours + ' colours of the same product. Remove a colour of ' + x.name + ' and place a second order for it.';
    if (set.size > 1 && lines.get(x.id) > BAG_LIMIT.mixed) return 'One order can hold ' + BAG_LIMIT.mixed + ' colour and size choices of the same product when you mix colours. Move some of ' + x.name + ' to a second order.';
  }
  return '';
}
/* why each bag line can't be ordered ('' when it can); lines of a colour without per-size stock share its total */
function bagIssues(bag, products) {
  const used = new Map();
  return bag.map(x => {
    const p = products.find(q => q.id === x.id), c = p && p.colors.find(k => k[0] === x.color);
    if (!c) return 'No longer available';
    const key = JSON.stringify([p.id, c[0], c[3] ? x.size : '']), before = used.get(key) || 0;
    const left = Math.max(0, sizeLeft(c, x.size) - before);
    used.set(key, before + x.qty);
    return x.qty <= left ? '' : left ? 'Only ' + left + ' left' : 'Sold out';
  });
}
/* order lines come from customers' browsers: keep only real lines, with numeric quantity and price */
const itemsOf = o => (o && Array.isArray(o.items) ? o.items : []).filter(x => x && typeof x === 'object')
  .map(x => Object.assign({}, x, { qty: Math.max(0, Math.floor(Number(x.qty)) || 0), price: Number(x.price) || 0 }));
/* a customer's own GSTIN, optional on every bill. Keep the pattern in step with firestore.rules */
const cleanGstin = v => String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
const gstinOk = v => /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/.test(v);
const discountPct = p => (p.mrp > p.price ? Math.round((p.mrp - p.price) / p.mrp * 100) : 0);
/* fit label from the fabric line, e.g. "… · Oversized fit · …" → "OVERSIZED FIT" */
function fitOf(p) {
  const seg = String(p.fabric || '').split('·').map(s => s.trim()).find(s => /\bfit\b/i.test(s));
  return seg ? seg.toUpperCase() : '';
}
/* garment image URL for a colour (flat garment) */
function garmentUrl(p, ci) {
  if (p.src === 'custom' && !tintOn(p, p.colors[ci][1])) return Promise.resolve(p.img);
  return Promise.resolve(readyUrl(p, ci, 'g')).then(u => u || variant(p, ci, 'g'));
}
/* "model wearing" image for a colour: uploaded model photo, or realistic studio model composite; null for kids */
/* an uploaded product has a model shot only if a model photo or AI try-on was saved; a lone garment
   photo is never pasted onto the studio model, which would show someone else's styling */
const hasModelShot = p => !!(p.modelImg || (p.src === 'custom'
  ? (p.cat === 'womens' ? p.tryonWomensUrl : p.cat === 'mens' ? p.tryonMensUrl : '')
  : (p.cat === 'womens' || p.cat === 'mens')));
function modelUrl(p, ci) {
  if (p.modelImg) return Promise.resolve(p.modelImg);
  if (!hasModelShot(p)) return Promise.resolve(null);
  if (p.cat === 'womens') return Promise.resolve(readyUrl(p, ci, 'w')).then(u => u || variant(p, ci, 'w'));
  if (p.cat === 'mens') return Promise.resolve(readyUrl(p, ci, 'm')).then(u => u || variant(p, ci, 'm'));
  return Promise.resolve(null);
}
function stockInfo(n) {
  if (n <= 0) return ['out', '● Out of Stock'];
  if (n <= 5) return ['low', '● Low Stock (' + n + ' left)'];
  return ['ok', '● In Stock (' + n + ' left)'];
}

w.RYTHAM = {
  WA, UPI_CONFIG, upiIntent, BILL_CONFIG, KEY, SIZES, CAT_LABEL, SEED, STUDIO_MODEL, WOMEN_BASE, WSHEET, WDEMO, GARM_URL, MODEL_URL, ANCHOR, REGION, hasWomenSheet, womenFrame,
  clamp, inr, esc, store, uid, hexOk, sizeLeft, BAG_LIMIT, bagTooBig, bagIssues, itemsOf, cleanGstin, gstinOk, normalize, seedCatalog, loadCatalog, saveCatalog, catalogCached, whenCatalog, cdn, onCloud,
  isFresh: () => catalogFresh, tintOn, colorIndex,
  placeCustom, compositeOnModel, frameOf, variant, readyUrl, warm, garmentHTML, paintGarment, loadImg,
  cart, setCart, orders, setOrders, deductStock, stockInfo,
  discountPct, fitOf, garmentUrl, modelUrl, hasModelShot,
};
})(window);
