/* Runs the real placeOrder from rytham-cloud.js against firestore.rules in the local emulator. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as F from 'firebase/firestore';

F.setLogLevel('silent');
const root = new URL('../', import.meta.url);
const read = f => fs.readFileSync(new URL(f, root), 'utf8');
const cloud = read('rytham-cloud.js');
const [, LINES, COLOURS, MIXED] = read('rytham-core.js').match(/BAG_LIMIT = \{ lines: (\d+), colours: (\d+), mixed: (\d+) \}/).map(Number);
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];

class OrderError extends Error { constructor(code, m, info) { super(m); this.code = code; this.info = info; } }
let env, db, placeOrder, placeSignedIn;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-rytham', firestore: { host: '127.0.0.1', port: 8791, rules: read('firestore.rules') } });
  db = env.unauthenticatedContext().firestore();
  const body = cloud.slice(cloud.indexOf('async function placeOrder(o)'), cloud.indexOf('function watchMyOrders'));
  const build = (user, store, proof) => new Function('auth', 'db', 'doc', 'runTransaction', 'serverTimestamp', 'PROMOS', 'OrderError', 'proofOk', 'UPI', body + ';return placeOrder')(
    { currentUser: user }, store, F.doc, F.runTransaction, F.serverTimestamp, { RYTHAM10: 0.1 }, OrderError, () => proof, { pa: 'x@y' });
  placeOrder = build(null, db, false);
  const email = 'meena@example.com';
  placeSignedIn = build({ uid: 'meena', email }, env.authenticatedContext('meena', { email, email_verified: true }).firestore(), true);
});
after(() => env.cleanup());

let n = Date.now() % 1e6;
const newId = () => 'RYT-261223-T' + (++n);
const product = (colours, sizes, qty = 5, price = 100) => ({
  name: 'Tee', price, sizes: SIZES.slice(0, sizes),
  colors: Array.from({ length: colours }, (_, i) => Object.assign({ name: 'C' + i, hex: '#00000' + i, no: i + 1, stock: sizes ? qty * sizes : qty },
    sizes ? { sizeStock: Object.fromEntries(SIZES.slice(0, sizes).map(s => [s, qty])) } : {})),
});
const seed = docs => env.withSecurityRulesDisabled(async c => { const s = c.firestore(); for (const [id, d] of Object.entries(docs)) await F.setDoc(F.doc(s, 'products', id), d); });
const load = async path => { let d; await env.withSecurityRulesDisabled(async c => { d = (await F.getDoc(F.doc(c.firestore(), path))).data(); }); return d; };
const input = (items, total, extra) => Object.assign({
  orderId: newId(), customer: { name: 'Meena Rajan', phone: '9876543210', email: '' }, delivery: { mode: 'Store Pickup' },
  items, utr: '412345678901', expectedTotal: total,
}, extra);
/* the order that costs the rules the most to check: signed in, promo, screenshot, home delivery, GSTIN */
const placeFull = lines => placeSignedIn(input(lines, 90 * lines.length, {
  customer: { name: 'Meena Rajan', phone: '9876543210', email: '', gstin: '33ABCDE1234F1Z5' },
  promo: 'RYTHAM10', screenshotUrl: 'https://res.cloudinary.com/u0to6onr/image/upload/v1/proof.webp',
  delivery: { mode: 'Home Delivery', address: '14 Avinashi Road, Peelamedu', pincode: '641004' },
}));
const line = (id, c, size, qty = 1) => ({ id, color: 'C' + c, size, qty });

for (const colours of [1, 2, 4, 10]) for (const sizes of [0, 1, 5, 8]) {
  test(`checkout: ${colours} colours, ${sizes} sizes`, async () => {
    await seed({ p: product(colours, sizes) });
    await placeOrder(input([line('p', colours - 1, 'XS', 2)], 200));
    assert.equal((await load('products/p')).colors[colours - 1].stock, (sizes ? 5 * sizes : 5) - 2);
  });
}
test('checkout: kids sizes', async () => {
  const p = product(2, 1);
  p.colors.forEach(c => { c.sizeStock = { '4Y': 2, '10Y': 3 }; });
  await seed({ p });
  await placeOrder(input([line('p', 1, '10Y', 3)], 300));
  assert.deepEqual((await load('products/p')).colors[1].sizeStock, { '4Y': 2, '10Y': 0 });
});

for (const sizes of [['XS', 'S', 'XL', '4XL'], ['L', 'M', 'S', '4XL'], ['XL', 'XXL', '3XL', '4XL']]) {
  test('the largest bag the site allows: one product in the most colours, sizes ' + sizes, async () => {
    await seed({ p: product(10, 8) });
    const lines = Array.from({ length: MIXED }, (_, i) => line('p', i % COLOURS ? 9 : 0, sizes[Math.floor(i / COLOURS)]));
    await placeFull(lines);
  });
}
test('the largest bag: most products, each in the most colours', async () => {
  const docs = Object.fromEntries(Array.from({ length: Math.floor(LINES / COLOURS) }, (_, i) => ['v' + i, product(10, 8)]));
  await seed(docs);
  await placeFull(Object.keys(docs).flatMap(id => Array.from({ length: COLOURS }, (_, c) => line(id, c ? 9 : 0, '4XL'))));
});
test('the largest bag: different products with 10 colours and 8 sizes', async () => {
  const docs = Object.fromEntries(Array.from({ length: LINES }, (_, i) => ['w' + i, product(10, 8)]));
  await seed(docs);
  await placeFull(Object.keys(docs).map(id => line(id, 9, '4XL')));
});
test('one product: same colour in every size the limit allows', async () => {
  await seed({ p: product(10, 8) });
  await placeFull(SIZES.slice(0, LINES).map(s => line('p', 9, s)));
});
test('promo rounding matches the browser', async () => {
  for (const price of [1199, 1095, 1105, 2495, 2899, 15, 25, 35, 1005]) {
    await seed({ p: product(2, 5, 5, price) });
    await placeOrder(input([line('p', 1, 'M')], price - Math.round(price * 0.1), { promo: 'RYTHAM10' }));
  }
});

test('GSTIN is saved on the order and the guest copy, and left out when empty', async () => {
  await seed({ p: product(1, 1) });
  for (const gstin of ['33ABCDE1234F1Z5', '']) {
    const o = input([line('p', 0, 'XS')], 100, { customer: { name: 'Meena Rajan', phone: '9876543210', email: '', gstin } });
    await placeOrder(o);
    assert.equal((await load('orders/' + o.orderId)).customer.gstin, gstin || undefined);
    assert.equal((await load('tracking/' + o.orderId + '_9876543210')).gstin, gstin || undefined);
  }
});

test('retrying a saved order returns it and takes stock once', async () => {
  await seed({ p: product(1, 1, 1) });
  const o = input([line('p', 0, 'XS')], 100);
  await placeOrder(o);
  const again = await placeOrder(o);
  assert.equal(again.orderId, o.orderId);
  assert.equal(again.total, 100);
  assert.equal((await load('products/p')).colors[0].stock, 0);
});

const item = x => Object.assign({ id: 'p', name: 'Tee', category: '', color: 'C0', hex: '#000000', size: 'S', qty: 1, price: 100, img: '' }, x);
function forge({ order = {}, items = [item()], tracking = {}, tItems, colour, trackOnly = false }) {
  const id = newId(), b = F.writeBatch(db), at = F.serverTimestamp();
  const o = Object.assign({
    orderId: id, userId: null, customer: { name: 'Meena Rajan', phone: '9876543210', email: '' }, delivery: { mode: 'Store Pickup', address: '', pincode: '' },
    items, subtotal: 100, discount: 0, promo: null, total: 100, amount: 100, utr: '412345678901', utrNumber: '412345678901', payment: 'UPI',
    status: 'Pending Verification', paymentMethod: 'UPI_QR', paymentStatus: 'Pending Verification', paymentScreenshotUrl: null, upiId: 'x@y', createdAt: at, updatedAt: at,
  }, order);
  if (!trackOnly) b.set(F.doc(db, 'orders', id), o);
  b.set(F.doc(db, 'tracking', id + '_9876543210'), Object.assign({
    orderId: id, phone: '9876543210', status: 'Pending Verification', total: o.total, mode: 'Store Pickup', paymentMethod: 'UPI_QR', paymentStatus: 'Pending Verification',
    utrNumber: o.utr, customerName: 'Meena Rajan', subtotal: o.subtotal, discount: o.discount, promo: o.promo,
    items: tItems || items.map(x => { if (!x) return x; const { id: _, category, ...rest } = x; return rest; }), createdAt: at, updatedAt: at,
  }, tracking));
  if (colour) b.update(F.doc(db, 'products', 'p'), { lastOrder: id, colors: product(2, 5).colors.map(colour) });
  return b.commit();
}
const sell = (c, i) => i ? c : { ...c, stock: c.stock - 1, sizeStock: { ...c.sizeStock, S: c.sizeStock.S - 1 } };
const forgeries = {
  'order without taking stock': {},
  'total of 1': { order: { total: 1, amount: 1 }, colour: sell },
  'line price of 1': { items: [item({ price: 1 })], order: { subtotal: 1, total: 1, amount: 1 }, colour: sell },
  'invented discount': { order: { discount: 99, total: 1, amount: 1 }, colour: sell },
  'HTML as quantity': { items: [item({ qty: '<img src=x>' })], colour: sell },
  'null line': { items: [null], colour: sell },
  'huge quantity': { items: [item({ qty: 100000 })], order: { subtotal: 1e7, total: 1e7, amount: 1e7 }, colour: sell },
  'all stock taken for one piece': { colour: c => ({ ...c, stock: 0, sizeStock: Object.fromEntries(Object.keys(c.sizeStock).map(s => [s, 0])) }) },
  'size stock raised': { colour: (c, i) => i ? c : { ...sell(c, 0), sizeStock: { ...c.sizeStock, M: 99 } } },
  'barcode number changed': { colour: (c, i) => ({ ...sell(c, i), no: 9 }) },
  'invoice number set by customer': { order: { invoiceNo: 'RY/2026-27/0001' }, colour: sell },
  'posing as a store sale': { order: { channel: 'store' }, colour: sell },
  'HTML in the tracking copy': { tItems: [{ name: 'Tee', color: 'C0', hex: '#000000', size: 'S', qty: '<img src=x>', price: 100, img: '' }], colour: sell },
  'HTML as GSTIN': { order: { customer: { name: 'Meena Rajan', phone: '9876543210', email: '', gstin: '<img src=x>' } }, tracking: { gstin: '<img src=x>' }, colour: sell },
  'GSTIN only in the tracking copy': { tracking: { gstin: '33ABCDE1234F1Z5' }, colour: sell },
  'extra tracking field': { tracking: { invoiceNo: 'FAKE' }, colour: sell },
  'tracking without an order': { trackOnly: true },
};
test('hand-written honest order is accepted', async () => { await seed({ p: product(2, 5) }); await forge({ colour: sell }); });
for (const [name, x] of Object.entries(forgeries)) {
  test('refused: ' + name, async () => { await seed({ p: product(2, 5) }); await assert.rejects(forge(x), e => e.code === 'permission-denied'); });
}
test('refused: taking stock against an order that already exists', async () => {
  await seed({ p: product(2, 5), q: product(1, 1) });
  const o = input([line('q', 0, 'XS')], 100);
  await placeOrder(o);
  await assert.rejects(F.updateDoc(F.doc(db, 'products', 'p'), { lastOrder: o.orderId, colors: product(2, 5).colors.map(sell) }), e => e.code === 'permission-denied');
});
