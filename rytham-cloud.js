/* RYTHAM cloud layer — Firebase v10 (Auth + Cloud Firestore) + Cloudinary unsigned uploads.
   Loaded as <script type="module" src="rytham-cloud.js"> on every page, after rytham-core.js where present.
   - Live product catalog: Firestore `products` → local cache (rytham_catalog) → 'rytham:catalog' event
   - Customer auth modal (email/password + Google) and the header account chip in any [data-account] element
   - users/{uid} profile (name, email, phone, savedAddress, wishlist) with wishlist sync
   - Checkout transaction (stock decrement + order + guest tracking doc), order queries, Cloudinary upload
   <html data-rc="admin"> skips the customer UI and the catalog cache (admin.html manages its own listeners).
   Exposed as window.RC; 'rc:ready' fires on document once it is available. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInWithPopup,
  signInWithRedirect, GoogleAuthProvider, signOut, updateProfile, sendPasswordResetEmail, sendEmailVerification,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy,
  runTransaction, serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyAv57XoFLASK4nxVSSNO7p02jq58KJ8JCw',
  authDomain: 'rytham-5631b.firebaseapp.com',
  projectId: 'rytham-5631b',
  storageBucket: 'rytham-5631b.firebasestorage.app',
  messagingSenderId: '530270607998',
  appId: '1:530270607998:web:5736adbd1763d6636a162f',
  measurementId: 'G-4SW9ZDSQPE',
};
const ADMIN_EMAIL = 'aanandh.chand@gmail.com';
const SITE = 'https://heyrytham.in';
const WA = '919943307979';
/* merchant UPI comes from UPI_CONFIG in rytham-core.js (the single place to change it) */
const UPI_CFG = (window.RYTHAM && window.RYTHAM.UPI_CONFIG) || { upiId: 'manirathnamtex2238@canara', merchantName: 'RYTHAM', currency: 'INR' };
const UPI = { pa: UPI_CFG.upiId, pn: UPI_CFG.merchantName };
/* order payment states shown to customers and the admin */
const PAY_STATUSES = ['Pending Verification', 'Paid', 'Rejected'];
/* orders placed before paymentStatus existed: infer it from the fulfilment status */
function payStatusOf(o) {
  if (o && PAY_STATUSES.includes(o.paymentStatus)) return o.paymentStatus;
  const st = o && o.status;
  if (!st || st === 'Pending Verification') return 'Pending Verification';
  if (st === 'Cancelled') return 'Rejected';
  return 'Paid';
}
const CLOUDINARY = { url: 'https://api.cloudinary.com/v1_1/u0to6onr/image/upload', preset: 'syappdme' };
const STATUSES = ['Pending Verification', 'Payment Confirmed', 'Dispatched', 'Delivered', 'Cancelled'];
const PROMOS = { RYTHAM10: 0.10 };
const CAT_IN = { "Men's": 'mens', "Women's": 'womens', Kids: 'kids' };
const CAT_OUT = { mens: "Men's", womens: "Women's", kids: 'Kids' };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const R = window.RYTHAM || null;
const ROLE = document.documentElement.dataset.rc || 'shop';
const isAdminEmail = u => !!u && (u.email || '').toLowerCase() === ADMIN_EMAIL;
const ev = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ms = t => (t && typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : 0);
const toDate = t => (t && typeof t.toDate === 'function' ? t.toDate() : t ? new Date(t) : null);

/* Firestore product → the shape rytham-core.js renders (colors as [name, hex, stock]) */
function fromDoc(id, d) {
  const p = {
    id, name: d.name, cat: CAT_IN[d.category] || d.cat || 'mens', price: d.price, mrp: d.mrp,
    fabric: d.fitFabric || '', sizes: d.sizes, created: ms(d.createdAt), rev: ms(d.updatedAt) || 1,
    colors: (Array.isArray(d.colors) ? d.colors : []).map(c => c.sizeStock ? [c.name, c.hex, c.stock, c.sizeStock] : [c.name, c.hex, c.stock]),
  };
  if (d.src === 'sprite' && Array.isArray(d.g)) {
    Object.assign(p, { src: 'sprite', g: d.g, m: d.m, t: d.t, wk: d.wk, base: d.base, grey: !!d.grey });
  } else {
    Object.assign(p, { src: 'custom', img: R ? R.cdn(d.garmentUrl, 1000) : d.garmentUrl, topPct: d.topPct, widthPct: d.widthPct, topPctW: d.topPctW, widthPctW: d.widthPctW });
  }
  if (d.modelUrl) p.modelImg = R ? R.cdn(d.modelUrl, 1200) : d.modelUrl;
  if (d.tryonMensUrl) p.tryonMensUrl = R ? R.cdn(d.tryonMensUrl, 1200) : d.tryonMensUrl;
  if (d.tryonWomensUrl) p.tryonWomensUrl = R ? R.cdn(d.tryonWomensUrl, 1200) : d.tryonWomensUrl;
  if (Number.isInteger(d.wf)) p.wf = d.wf;
  return p;
}
function syncCatalog() {
  if (!R || ROLE === 'admin') return;
  onSnapshot(collection(db, 'products'), snap => {
    /* offline, Firestore reports an empty cached list: keep the saved catalogue instead of emptying the shop */
    if (snap.empty && snap.metadata.fromCache) { ev('rytham:catalog-error', { code: 'unavailable' }); return; }
    const list = snap.docs.map(s => fromDoc(s.id, s.data())).sort((a, b) => b.created - a.created);
    R.store.set(R.KEY.catalog, { v: 2, cloud: true, updated: Date.now(), products: list });
    ev('rytham:catalog', { products: list, fromCache: snap.metadata.fromCache });
    if (R.shop) R.shop.refresh();
  }, err => {
    console.warn('[RYTHAM] products listener', err);
    ev('rytham:catalog-error', err);
  });
}

const state = { user: null, profile: null, ready: false };
const subs = new Set();
let pendingProfile = null;          /* name/phone typed in Create Account, used when the profile doc is created */
let lastWl = R ? JSON.stringify(R.store.get(R.KEY.favs, [])) : null, wlT = 0;
/* whose wishlist this browser holds: { uid, dirty }, dirty while a change hasn't reached the account; null for a guest */
const WL_KEY = 'rytham_favs_owner';
const wlOwner = () => (R ? R.store.get(WL_KEY, null) : null);

function onUser(cb) { subs.add(cb); if (state.ready) cb(state.user, state.profile); return () => subs.delete(cb); }
function emitUser() {
  subs.forEach(cb => { try { cb(state.user, state.profile); } catch (e) { console.error(e); } });
  ev('rc:user', state);
  renderAccount();
}
async function ensureProfile(user) {
  const ref = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);
  const local = R ? R.store.get(R.KEY.favs, []) : [], own = wlOwner();
  const mine = !own || own.uid === user.uid;
  let data;
  if (!snap.exists()) {
    data = {
      name: (pendingProfile && pendingProfile.name) || user.displayName || '',
      email: user.email || '',
      phone: (pendingProfile && pendingProfile.phone) || '',
      savedAddress: '',
      wishlist: mine ? local : [],
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    await setDoc(ref, data, { merge: true });
  } else {
    data = snap.data();
    const remote = Array.isArray(data.wishlist) ? data.wishlist : [];
    /* guest picks are added once, at sign-in; after that the account's list wins unless this browser has unsent changes */
    const wl = !own ? Array.from(new Set(remote.concat(local))) : mine && own.dirty ? local : remote;
    const patch = {};
    if (JSON.stringify(wl) !== JSON.stringify(remote)) patch.wishlist = wl;
    if (!data.email && user.email) patch.email = user.email;
    const nm = (pendingProfile && pendingProfile.name) || user.displayName;
    if (!data.name && nm) patch.name = nm;
    if (!data.phone && pendingProfile && pendingProfile.phone) patch.phone = pendingProfile.phone;
    if (Object.keys(patch).length) { patch.updatedAt = serverTimestamp(); await setDoc(ref, patch, { merge: true }); Object.assign(data, patch); }
    data.wishlist = wl;
  }
  pendingProfile = null;
  if (R) {
    R.store.set(R.KEY.favs, data.wishlist || []);
    R.store.set(WL_KEY, { uid: user.uid, dirty: false });
    lastWl = JSON.stringify(data.wishlist || []);
    if (R.shop) R.shop.refresh();
  }
  return data;
}
async function saveProfile(patch) {
  const u = auth.currentUser; if (!u) return null;
  await setDoc(doc(db, 'users', u.uid), Object.assign({}, patch, { updatedAt: serverTimestamp() }), { merge: true });
  state.profile = Object.assign({}, state.profile || {}, patch);
  renderAccount();
  return state.profile;
}
/* wishlist → users/{uid}.wishlist (rytham-shop.js fires 'rytham:change' on every bag/wishlist change) */
document.addEventListener('rytham:change', () => {
  if (!R || ROLE === 'admin') return;
  const wl = R.store.get(R.KEY.favs, []), s = JSON.stringify(wl);
  if (s === lastWl) return;
  lastWl = s;
  const own = wlOwner();
  if (own) R.store.set(WL_KEY, { uid: own.uid, dirty: true });
  if (!state.user) return;
  clearTimeout(wlT);
  wlT = setTimeout(pushWishlist, 600);
});
function pushWishlist() {
  clearTimeout(wlT);
  const own = wlOwner(), u = state.user;
  if (!u || !own || own.uid !== u.uid || !own.dirty) return Promise.resolve();
  const wl = R.store.get(R.KEY.favs, []), s = JSON.stringify(wl);
  return setDoc(doc(db, 'users', u.uid), { wishlist: wl, updatedAt: serverTimestamp() }, { merge: true })
    .then(() => {
      if (state.profile) state.profile.wishlist = wl;
      if (lastWl === s) R.store.set(WL_KEY, { uid: u.uid, dirty: false });
    })
    .catch(e => console.warn('[RYTHAM] wishlist sync', e));
}

onAuthStateChanged(auth, async user => {
  state.user = user;
  state.profile = null;
  /* signed out: the account's wishlist must not stay for the next person on this browser */
  if (!user && ROLE !== 'admin' && wlOwner()) {
    R.store.set(WL_KEY, null); R.store.set(R.KEY.favs, []);
    lastWl = '[]';
    if (R.shop) R.shop.refresh();
  }
  if (user && ROLE !== 'admin') {
    try { state.profile = await ensureProfile(user); } catch (e) { console.warn('[RYTHAM] profile', e); }
  }
  state.ready = true;
  emitUser();
});

const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: 'select_account' });
async function signInGoogle() {
  try { return await signInWithPopup(auth, google); }
  catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, google);
    throw e;
  }
}
const signInEmail = (email, pw) => signInWithEmailAndPassword(auth, String(email).trim(), pw);
async function signUpEmail(name, phone, email, pw) {
  pendingProfile = { name: String(name || '').trim(), phone: String(phone || '').trim() };
  const cred = await createUserWithEmailAndPassword(auth, String(email).trim(), pw);
  if (pendingProfile && pendingProfile.name) { try { await updateProfile(cred.user, { displayName: pendingProfile.name }); } catch (e) {} }
  return cred;
}
const resetPassword = email => sendPasswordResetEmail(auth, String(email).trim());
/* send a last wishlist change first, but never let a dead connection block signing out */
const logOut = () => Promise.race([pushWishlist(), new Promise(r => setTimeout(r, 1500))]).then(() => signOut(auth));
function authMessage(e) {
  const c = (e && e.code) || '';
  const M = {
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'No account with this email — create one instead.',
    'auth/invalid-login-credentials': 'Wrong email or password.',
    'auth/email-already-in-use': 'An account with this email already exists — sign in instead.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/missing-password': 'Enter your password.',
    'auth/too-many-requests': 'Too many attempts. Please wait a minute and try again.',
    'auth/network-request-failed': 'Network error — check your connection.',
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': '',
    'auth/unauthorized-domain': 'This website domain is not authorised for sign-in yet (Firebase → Authentication → Settings → Authorised domains).',
    'auth/operation-not-allowed': 'This sign-in method is not enabled yet in Firebase Authentication.',
    'auth/account-exists-with-different-credential': 'This email is registered with a different sign-in method.',
  };
  return c in M ? M[c] : (e && e.message) || 'Something went wrong. Please try again.';
}
const firstName = () => {
  const u = state.user; if (!u) return '';
  const n = (state.profile && state.profile.name) || u.displayName || (u.email || '').split('@')[0] || 'there';
  return n.trim().split(/\s+/)[0];
};

const CSS = `
.rc-acct{display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 14px;border-radius:10px;border:0;background:transparent;color:#0b0b0b;font:700 13px/1 "Inter",system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:background .2s}
.rc-acct:hover{background:#f2f2f2}
.rc-acct svg{width:20px;height:20px;flex:none}
.rc-acct .car{font-size:10px;opacity:.6}
.rc-wait{opacity:0;pointer-events:none}
.rc-menu{position:relative;display:inline-block}
.rc-dd{position:absolute;right:0;top:calc(100% + 8px);min-width:200px;background:#fff;border-radius:14px;border:1px solid rgba(11,11,11,.08);box-shadow:0 18px 50px rgba(11,11,11,.14);padding:6px;z-index:120;opacity:0;visibility:hidden;transform:translateY(-6px);transition:opacity .2s,transform .25s cubic-bezier(.2,.8,.2,1),visibility 0s linear .25s}
.rc-menu.open .rc-dd{opacity:1;visibility:visible;transform:none;transition:opacity .2s,transform .25s cubic-bezier(.2,.8,.2,1)}
.rc-dd .who{padding:10px 12px 8px;font:500 12px/1.4 "Inter",sans-serif;color:#6b6b6b;border-bottom:1px solid rgba(11,11,11,.07);margin-bottom:4px;overflow:hidden;text-overflow:ellipsis}
.rc-dd .who b{display:block;color:#0b0b0b;font-size:13.5px}
.rc-dd a,.rc-dd button{display:flex;width:100%;align-items:center;gap:10px;padding:11px 12px;border-radius:10px;border:0;background:none;font:600 13.5px/1 "Inter",sans-serif;color:#0b0b0b;text-decoration:none;cursor:pointer;text-align:left}
.rc-dd a:hover,.rc-dd button:hover{background:#fafafa}
.rc-dd button{color:#c0392b}
@media (max-width:640px){.rc-acct .t,.rc-acct .car{display:none}.rc-acct{padding:0 10px}}
.rc-ov{position:fixed;inset:0;z-index:200;display:grid;place-items:center;padding:16px;background:rgba(11,11,11,.42);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s linear .3s}
.rc-ov.show{opacity:1;visibility:visible;transition:opacity .3s ease}
.rc-box{position:relative;width:min(420px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;border-radius:24px;padding:30px 26px 24px;box-shadow:0 30px 80px rgba(0,0,0,.25);font-family:"Inter",system-ui,sans-serif;color:#0b0b0b;transform:translateY(14px) scale(.98);transition:transform .4s cubic-bezier(.2,.8,.2,1)}
.rc-ov.show .rc-box{transform:none}
.rc-dd .ic{width:16px;height:16px;flex:none;color:#6b6b6b}
.rc-x .ic{width:15px;height:15px}
.rc-x{display:inline-grid;place-items:center;position:absolute;right:14px;top:14px;width:36px;height:36px;border-radius:50%;border:0;background:#fafafa;font-size:14px;cursor:pointer;color:#0b0b0b}
.rc-brand{font:900 13px/1 "Archivo","Inter",sans-serif;letter-spacing:.28em;color:#ff5a1f;margin-bottom:12px}
.rc-box h2{font:900 26px/1.05 "Archivo","Inter",sans-serif;text-transform:uppercase;letter-spacing:-.01em}
.rc-sub{font-size:13px;line-height:1.5;color:#6b6b6b;margin:8px 0 18px}
.rc-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:12px;background:#fafafa;margin-bottom:16px}
.rc-tabs button{height:38px;border:0;border-radius:9px;background:none;font:700 12.5px/1 "Inter",sans-serif;color:#6b6b6b;cursor:pointer}
.rc-tabs button.on{background:#fff;color:#0b0b0b;box-shadow:0 2px 8px rgba(0,0,0,.06)}
.rc-google{width:100%;height:48px;border-radius:12px;border:1px solid rgba(11,11,11,.14);background:#fff;display:flex;align-items:center;justify-content:center;gap:10px;font:700 14px/1 "Inter",sans-serif;color:#0b0b0b;cursor:pointer;transition:background .2s}
.rc-google:hover{background:#fafafa}
.rc-google svg{width:18px;height:18px}
.rc-or{display:flex;align-items:center;gap:10px;margin:16px 0;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#9a9a9a}
.rc-or::before,.rc-or::after{content:"";flex:1;height:1px;background:rgba(11,11,11,.1)}
.rc-box label{display:block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6b6b6b;margin-bottom:12px}
.rc-box input{display:block;width:100%;height:46px;margin-top:6px;padding:0 14px;border-radius:12px;border:1px solid rgba(11,11,11,.14);background:#fafafa;font:500 15px/1 "Inter",sans-serif;color:#0b0b0b;outline:none;text-transform:none;letter-spacing:0;transition:border-color .2s,background .2s}
.rc-box input:focus{border-color:#0b0b0b;background:#fff}
.rc-up{display:none}
.rc-box.up .rc-up{display:block}
.rc-box.up .rc-forgot{display:none}
.rc-forgot{border:0;background:none;padding:0;font:600 12px/1 "Inter",sans-serif;color:#6b6b6b;text-decoration:underline;cursor:pointer;margin:-2px 0 10px}
.rc-err{min-height:18px;font-size:12.5px;line-height:1.4;color:#d93a2b;margin-bottom:8px}
.rc-err.ok{color:#1a8f4f}
.rc-go{width:100%;height:50px;border-radius:12px;border:0;background:#0b0b0b;color:#fff;font:800 13px/1 "Archivo","Inter",sans-serif;letter-spacing:.04em;text-transform:uppercase;cursor:pointer;transition:background .2s}
.rc-go:hover{background:#ff5a1f}
.rc-go:disabled{opacity:.5;cursor:wait}
.rc-fine{font-size:11.5px;color:#9a9a9a;text-align:center;margin-top:14px;line-height:1.5}
`;
const GICON = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const UICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';

let modal = null, modalMode = 'in', modalDone = null;
function buildUI() {
  if (ROLE === 'admin' || modal) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const w = document.createElement('div');
  w.innerHTML = `
<div class="rc-ov" id="rcAuth" aria-hidden="true">
  <div class="rc-box" role="dialog" aria-modal="true" aria-labelledby="rcTitle">
    <button class="rc-x" type="button" data-rc-close aria-label="Close"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
    <div class="rc-brand">RYTHAM</div>
    <h2 id="rcTitle">Welcome back</h2>
    <p class="rc-sub" id="rcSub">Sign in to track your orders, save your delivery address and keep your wishlist on every device.</p>
    <div class="rc-tabs" role="tablist"><button type="button" role="tab" data-rc-tab="in" class="on">Sign In</button><button type="button" role="tab" data-rc-tab="up">Create Account</button></div>
    <button class="rc-google" type="button" id="rcGoogle">${GICON}Continue with Google</button>
    <div class="rc-or">or use email</div>
    <form id="rcForm" novalidate>
      <div class="rc-up">
        <label>Full name<input id="rcName" autocomplete="name" placeholder="Your name"></label>
        <label>Mobile (WhatsApp)<input id="rcPhone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="10-digit mobile number"></label>
      </div>
      <label>Email<input id="rcEmail" type="email" autocomplete="email" placeholder="you@example.com"></label>
      <label>Password<input id="rcPw" type="password" autocomplete="current-password" placeholder="At least 6 characters"></label>
      <button type="button" class="rc-forgot" id="rcForgot">Forgot password?</button>
      <div class="rc-err" id="rcErr" role="alert"></div>
      <button class="rc-go" type="submit" id="rcGo">Sign In</button>
    </form>
    <p class="rc-fine">Guest checkout is always available — an account just makes tracking easier.</p>
  </div>
</div>`;
  document.body.appendChild(w.firstElementChild);
  modal = document.getElementById('rcAuth');
  const $m = id => document.getElementById(id);
  const err = (t, ok) => { const e = $m('rcErr'); e.textContent = t || ''; e.classList.toggle('ok', !!ok); };
  modal.addEventListener('click', e => {
    if (e.target === modal || e.target.closest('[data-rc-close]')) closeAuth();
    const tab = e.target.closest('[data-rc-tab]'); if (tab) setMode(tab.dataset.rcTab);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('show')) closeAuth(); });
  $m('rcGoogle').addEventListener('click', async () => {
    err('');
    try { await signInGoogle(); doneAuth(); } catch (e) { err(authMessage(e)); }
  });
  $m('rcForgot').addEventListener('click', async () => {
    const email = $m('rcEmail').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { err('Enter your email above, then tap “Forgot password?”.'); $m('rcEmail').focus(); return; }
    try { await resetPassword(email); err('Password reset link sent to ' + email + '.', true); } catch (e) { err(authMessage(e)); }
  });
  $m('rcForm').addEventListener('submit', async e => {
    e.preventDefault(); err('');
    const email = $m('rcEmail').value.trim(), pw = $m('rcPw').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) { err('Enter a valid email address.'); $m('rcEmail').focus(); return; }
    if (pw.length < 6) { err('Password must be at least 6 characters.'); $m('rcPw').focus(); return; }
    let name = '', phone = '';
    if (modalMode === 'up') {
      name = $m('rcName').value.trim();
      phone = $m('rcPhone').value.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
      if (name.length < 2) { err('Please enter your name.'); $m('rcName').focus(); return; }
      if (phone && !/^[6-9]\d{9}$/.test(phone)) { err('Enter a valid 10-digit mobile number (or leave it empty).'); $m('rcPhone').focus(); return; }
    }
    const go = $m('rcGo'); go.disabled = true;
    try {
      if (modalMode === 'up') await signUpEmail(name, phone, email, pw); else await signInEmail(email, pw);
      doneAuth();
    } catch (ex) { err(authMessage(ex)); }
    finally { go.disabled = false; }
  });
  document.addEventListener('click', e => {
    const open = e.target.closest('[data-rc-open]');
    if (open) { e.preventDefault(); openAuth(open.dataset.rcOpen === 'up' ? 'up' : 'in'); return; }
    const out = e.target.closest('[data-rc-out]');
    if (out) { e.preventDefault(); logOut().then(() => toast('Signed out')); return; }
    const chip = e.target.closest('.rc-menu > .rc-acct');
    document.querySelectorAll('.rc-menu.open').forEach(m => { if (!chip || m !== chip.parentNode) { m.classList.remove('open'); m.firstElementChild.setAttribute('aria-expanded', 'false'); } });
    if (chip) { const m = chip.parentNode, on = !m.classList.contains('open'); m.classList.toggle('open', on); chip.setAttribute('aria-expanded', String(on)); }
  });
}
function setMode(m) {
  modalMode = m;
  const box = modal.querySelector('.rc-box');
  box.classList.toggle('up', m === 'up');
  modal.querySelectorAll('[data-rc-tab]').forEach(b => b.classList.toggle('on', b.dataset.rcTab === m));
  document.getElementById('rcTitle').textContent = m === 'up' ? 'Create account' : 'Welcome back';
  document.getElementById('rcGo').textContent = m === 'up' ? 'Create Account' : 'Sign In';
  document.getElementById('rcPw').autocomplete = m === 'up' ? 'new-password' : 'current-password';
  document.getElementById('rcErr').textContent = '';
}
function openAuth(m, sub) {
  buildUI(); if (!modal) return Promise.resolve(null);
  setMode(m || 'in');
  if (sub) document.getElementById('rcSub').textContent = sub;
  modal.classList.add('show'); modal.setAttribute('aria-hidden', 'false');
  setTimeout(() => document.getElementById(modalMode === 'up' ? 'rcName' : 'rcEmail').focus(), 60);
  return new Promise(res => { modalDone = res; });
}
function closeAuth() {
  if (!modal) return;
  modal.classList.remove('show'); modal.setAttribute('aria-hidden', 'true');
  if (modalDone) { modalDone(auth.currentUser); modalDone = null; }
}
function doneAuth() {
  closeAuth();
  document.getElementById('rcPw').value = '';
  setTimeout(() => toast('Hi, ' + (firstName() || 'there') + ' — you’re signed in'), 400);
}
function toast(m) {
  if (R && R.shop) { R.shop.toast(m); return; }
  let t = document.getElementById('rcToast');
  if (!t) {
    t = document.createElement('div'); t.id = 'rcToast';
    t.style.cssText = 'position:fixed;left:50%;bottom:24px;z-index:210;transform:translateX(-50%);padding:12px 18px;border-radius:12px;background:#0b0b0b;color:#fff;font:600 13px/1.4 Inter,system-ui,sans-serif;opacity:0;transition:opacity .3s;pointer-events:none;max-width:calc(100vw - 32px);text-align:center';
    document.body.appendChild(t);
  }
  t.textContent = m; t.style.opacity = '1';
  clearTimeout(t._t); t._t = setTimeout(() => { t.style.opacity = '0'; }, 2400);
}
function renderAccount() {
  if (ROLE === 'admin') return;
  document.querySelectorAll('[data-account]').forEach(slot => {
    if (!state.ready) { slot.innerHTML = '<button class="rc-acct rc-wait" type="button" tabindex="-1">' + UICON + '<span class="t">Sign In</span></button>'; return; }
    if (!state.user) {
      slot.innerHTML = '<button class="rc-acct" type="button" data-rc-open="in" aria-label="Sign in">' + UICON + '<span class="t">Sign In</span></button>';
      return;
    }
    const u = state.user, nm = firstName();
    slot.innerHTML = '<div class="rc-menu"><button class="rc-acct" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Account menu">' + UICON +
      '<span class="t">Hi, ' + esc(nm) + '</span><span class="car">▾</span></button>' +
      '<div class="rc-dd" role="menu"><div class="who"><b>' + esc((state.profile && state.profile.name) || u.displayName || nm) + '</b>' + esc(u.email || '') + '</div>' +
      '<a href="orders.html" role="menuitem"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/></svg>My Orders</a>' +
      '<a href="collections.html" role="menuitem"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>Shop Collections</a>' +
      '<button type="button" data-rc-out role="menuitem">Sign Out</button></div></div>';
  });
}

async function uploadImage(file, name, tags) {
  const fd = new FormData();
  fd.append('file', file, name || (file && file.name) || 'rytham.webp');
  fd.append('upload_preset', CLOUDINARY.preset);
  fd.append('tags', tags || 'rytham');
  const r = await fetch(CLOUDINARY.url, { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.secure_url) throw new Error((j.error && j.error.message) || 'Cloudinary upload failed (' + r.status + ')');
  return j.secure_url;
}

class OrderError extends Error { constructor(code, msg, info) { super(msg); this.code = code; this.info = info || {}; } }
function newOrderId() {
  const d = new Date();
  const ymd = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
  return 'RYT-' + ymd + '-' + rnd;
}
const upiLink = (total, orderId) => (window.RYTHAM && window.RYTHAM.upiIntent)
  ? window.RYTHAM.upiIntent(total, orderId)
  : 'upi://pay?pa=' + UPI.pa + '&pn=' + encodeURIComponent(UPI.pn) + '&am=' + Number(total).toFixed(2) + '&cu=INR&tn=' + encodeURIComponent('Order-' + orderId);
/* only our own Cloudinary account's https URLs are stored as payment proof */
const proofOk = u => typeof u === 'string' && /^https:\/\/res\.cloudinary\.com\/u0to6onr\/image\/upload\/[^\s"'<>]+$/.test(u);
const trackingUrl = (orderId, phone) => SITE + '/orders.html?id=' + encodeURIComponent(orderId) + (phone ? '&phone=' + phone : '');
/* atomic checkout: re-reads every product, checks + decrements colour stock, writes orders/{id} and tracking/{id}_{phone}.
   input: { orderId, customer:{name, phone, email, gstin?}, delivery:{mode, address, pincode}, items:[{id, color, size, qty}], promo, utr, screenshotUrl?, expectedTotal } */
async function placeOrder(o) {
  const user = auth.currentUser;
  const orderRef = doc(db, 'orders', o.orderId);
  const trackRef = doc(db, 'tracking', o.orderId + '_' + o.customer.phone);
  return runTransaction(db, async tx => {
    /* already saved by an earlier attempt whose reply was lost: hand it back instead of selling twice */
    const saved = await tx.get(trackRef);
    if (saved.exists()) return savedOrder(saved.data(), o);
    const ids = Array.from(new Set(o.items.map(i => i.id)));
    const snaps = await Promise.all(ids.map(id => tx.get(doc(db, 'products', id))));
    const prods = {};
    snaps.forEach((s, k) => {
      if (!s.exists()) throw new OrderError('gone', 'An item in your bag is no longer available.', { id: ids[k] });
      const d = s.data();
      prods[s.id] = Object.assign({}, d, { colors: (d.colors || []).map(c => Object.assign({}, c)) });
    });
    let sub = 0;
    const items = o.items.map(it => {
      const d = prods[it.id], c = d.colors.find(k => k.name === it.color);
      if (!c) throw new OrderError('gone', d.name + ' in ' + it.color + ' is no longer available.', it);
      const sized = !!(c.sizeStock && typeof c.sizeStock === 'object');
      const what = d.name + ' (' + it.color + (sized ? ' / ' + it.size : '') + ')';
      const left = Math.max(0, Math.floor(Number(sized ? c.sizeStock[it.size] : c.stock) || 0));
      if (left < it.qty) throw new OrderError('stock', left ? 'Only ' + left + ' left of ' + what + '.' : what + ' just sold out.', Object.assign({}, it, { left }));
      if (sized) c.sizeStock = Object.assign({}, c.sizeStock, { [it.size]: left - it.qty });
      c.stock = Math.max(0, Math.floor(Number(c.stock) || 0) - it.qty);
      sub += d.price * it.qty;
      return { id: it.id, name: d.name, category: d.category || '', color: c.name, hex: c.hex, size: it.size, qty: it.qty, price: d.price, img: d.garmentUrl || '' };
    });
    const disc = PROMOS[o.promo] ? Math.round(sub * PROMOS[o.promo]) : 0;
    const total = sub - disc;
    if (total !== o.expectedTotal) throw new OrderError('price', 'Prices were just updated. The new total is ₹' + total.toLocaleString('en-IN') + '.', { total });
    ids.forEach(id => tx.update(doc(db, 'products', id), { colors: prods[id].colors, lastOrder: o.orderId }));
    const gstin = o.customer.gstin ? { gstin: o.customer.gstin } : {};
    const order = {
      orderId: o.orderId,
      userId: user ? user.uid : null,
      customer: Object.assign({ name: o.customer.name, phone: o.customer.phone, email: o.customer.email || (user && user.email) || '' }, gstin),
      delivery: { mode: o.delivery.mode, address: o.delivery.address || '', pincode: o.delivery.pincode || '' },
      items, subtotal: sub, discount: disc, promo: disc ? o.promo : null, total,
      utr: o.utr, payment: 'UPI', status: 'Pending Verification',
      /* UPI QR payment record, verified by the admin against the bank statement */
      paymentMethod: 'UPI_QR', paymentStatus: 'Pending Verification', utrNumber: o.utr,
      paymentScreenshotUrl: proofOk(o.screenshotUrl) ? o.screenshotUrl : null,
      amount: total, upiId: UPI.pa,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    tx.set(orderRef, order);
    tx.set(trackRef, Object.assign({
      orderId: o.orderId, phone: o.customer.phone, status: 'Pending Verification', total, mode: o.delivery.mode,
      paymentMethod: 'UPI_QR', paymentStatus: 'Pending Verification', utrNumber: o.utr,
      customerName: order.customer.name, subtotal: sub, discount: disc, promo: disc ? o.promo : null, /* for the printable bill; no address here */
      items: items.map(i => ({ name: i.name, color: i.color, hex: i.hex, size: i.size, qty: i.qty, price: i.price, img: i.img })),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }, gstin));
    return order;
  });
}
/* the guest tracking copy has no address or email, so those come from the form being resubmitted */
function savedOrder(t, o) {
  return {
    orderId: t.orderId,
    customer: { name: t.customerName, phone: t.phone, email: o.customer.email || '', gstin: t.gstin || '' },
    delivery: { mode: t.mode, address: o.delivery.address || '', pincode: o.delivery.pincode || '' },
    items: t.items, subtotal: t.subtotal, discount: t.discount, promo: t.promo, total: t.total, amount: t.total,
    utr: t.utrNumber, utrNumber: t.utrNumber, paymentScreenshotUrl: proofOk(o.screenshotUrl) ? o.screenshotUrl : null,
  };
}
function watchMyOrders(uid, cb, onErr) {
  return onSnapshot(query(collection(db, 'orders'), where('userId', '==', uid)), snap => {
    cb(snap.docs.map(d => d.data()).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)));
  }, onErr || (e => console.warn('[RYTHAM] my orders', e)));
}
async function lookupOrder(orderId, phone) {
  const s = await getDoc(doc(db, 'tracking', String(orderId).trim().toUpperCase() + '_' + phone));
  return s.exists() ? s.data() : null;
}

async function runTryOn({ endpoint, modelImage, garmentImage, category, garmentDes, garmentPhotoType, provider, onStatus }) {
  const ep = String(endpoint || '').trim().replace(/\/+$/, '');
  if (!ep) throw new Error('Set your Cloudflare Worker URL in AI Try-On Settings first.');
  const u = auth.currentUser;
  if (!u) throw new Error('Admin sign-in required to run AI Try-On.');
  const token = await u.getIdToken();

  if (onStatus) onStatus('Starting AI try-on…');
  const startRes = await fetch(ep, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ modelImage, garmentImage, category, garmentDes, garmentPhotoType, provider }),
  });
  const startData = await startRes.json().catch(() => ({}));
  if (!startRes.ok || !startData.id) {
    throw new Error(startData.error || 'Failed to start try-on (' + startRes.status + ')');
  }

  const prov = startData.provider;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 2200));
    const freshToken = await u.getIdToken();
    const pollRes = await fetch(ep + '?provider=' + encodeURIComponent(prov) + '&id=' + encodeURIComponent(startData.id), {
      headers: { Authorization: 'Bearer ' + freshToken },
    });
    const pollData = await pollRes.json().catch(() => ({}));
    if (!pollRes.ok) throw new Error(pollData.error || 'Polling failed (' + pollRes.status + ')');
    if (pollData.status === 'succeeded') return pollData;
    if (pollData.status === 'failed') throw new Error(pollData.error || 'AI try-on generation failed.');
    if (onStatus) onStatus('Fitting garment (' + (pollData.status || 'processing') + ')…');
  }
  throw new Error('AI try-on timed out. Please try again.');
}

const RC = {
  app, auth, db, firebaseConfig, ADMIN_EMAIL, SITE, WA, UPI, STATUSES, PAY_STATUSES, payStatusOf, PROMOS, savedOrder, CAT_IN, CAT_OUT,
  fs: { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, runTransaction, serverTimestamp, writeBatch },
  authFns: { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendEmailVerification },
  get user() { return state.user; }, get profile() { return state.profile; }, get ready() { return state.ready; },
  isAdminEmail, onUser, openAuth, closeAuth, signInEmail, signUpEmail, signInGoogle, resetPassword, logOut, authMessage, saveProfile,
  fromDoc, uploadImage, runTryOn, newOrderId, upiLink, trackingUrl, placeOrder, OrderError, watchMyOrders, lookupOrder, toDate, ms, toast,
};
window.RC = RC;

if (ROLE !== 'admin') { buildUI(); renderAccount(); }
syncCatalog();
ev('rc:ready', RC);
export default RC;
