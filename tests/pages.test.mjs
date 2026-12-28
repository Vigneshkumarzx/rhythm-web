/* Logic lifted straight from the shipped pages, run without a browser. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
const win = {}, disk = {};
vm.runInNewContext(read('rytham-core.js'), {
  window: win, document: { addEventListener() {} }, setTimeout, URL,
  localStorage: { getItem: k => disk[k] ?? null, setItem: (k, v) => { disk[k] = v; } },
});
const R = win.RYTHAM, plain = x => JSON.parse(JSON.stringify(x));
const admin = read('admin.html'), orders = read('orders.html');

const products = [{ id: 'p', colors: [['Bone', '#ffffff', 5, { S: 0, M: 1, L: 4 }], ['Navy', '#000080', 4]] }];
const bag = (color, size, qty, id = 'p') => ({ id, name: 'Tee', color, size, qty });
test('bag stock is checked per size, not per colour', () => {
  assert.deepEqual(plain(R.bagIssues([bag('Bone', 'S', 1), bag('Bone', 'M', 2), bag('Bone', 'L', 4)], products)), ['Sold out', 'Only 1 left', '']);
});
test('sizes of a colour without per-size stock share its total', () => {
  assert.deepEqual(plain(R.bagIssues([bag('Navy', 'M', 3), bag('Navy', 'L', 3)], products)), ['', 'Only 1 left']);
});
test('missing product or colour is reported', () => {
  assert.deepEqual(plain(R.bagIssues([bag('Red', 'M', 1), bag('Bone', 'M', 1, 'gone')], products)), ['No longer available', 'No longer available']);
});
test('bag limits', () => {
  const n = (k, f) => Array.from({ length: k }, (_, i) => f(i));
  assert.equal(R.bagTooBig(n(7, i => bag('Bone', 'M', 1, 'p' + i))), '');
  assert.match(R.bagTooBig(n(8, i => bag('Bone', 'M', 1, 'p' + i))), /Remove 1/);
  assert.match(R.bagTooBig(n(3, i => bag('C' + i, 'M', 1))), /2 colours/);
  assert.equal(R.bagTooBig(n(7, i => bag('Bone', 'S' + i, 1))), '');
  assert.equal(R.bagTooBig(n(5, i => bag('C' + i % 2, 'S' + i, 1))), '');
  assert.match(R.bagTooBig(n(6, i => bag('C' + i % 2, 'S' + i, 1))), /mix colours/);
});

test('GSTIN clean-up and format', () => {
  assert.equal(R.cleanGstin(' 33 abcde1234f1z5 '), '33ABCDE1234F1Z5');
  assert.ok(R.gstinOk('33ABCDE1234F1Z5'));
  for (const bad of ['', '33ABCDE1234F1Z', '3XABCDE1234F1Z5', 'ABCDE1234F1Z533']) assert.ok(!R.gstinOk(bad), bad);
});

const evil = { orderId: 'RYT-1', items: [null, 'x', { name: 'Tee', color: 'Bone', size: 'M', price: 1, qty: '<img src=x onerror=alert(1)>' }] };
test('customer page: hostile order lines cannot inject HTML', () => {
  const src = between(orders, 'const STEPS', 'let unLk');
  const html = new Function('R', 'inr', 'esc', 'window', src + ';return orderHTML')(R, R.inr, R.esc, {})(evil);
  assert.ok(!html.includes('onerror'));
});
const RC = { payStatusOf: () => 'Paid', toDate: () => null, STATUSES: ['Dispatched'], trackingUrl: () => '' };
test('admin page: hostile order lines cannot inject HTML', () => {
  const src = between(admin, 'const SCLS', 'let oFilter') + between(admin, 'function waText', 'function filteredOrders') + between(admin, 'function orderCard', "$('#oFilter')");
  const card = new Function('R', 'RC', 'inr', 'esc', src + ';return orderCard')(R, RC, R.inr, R.esc);
  assert.ok(!card({ _id: 'x', ...evil, items: R.itemsOf(evil) }).includes('onerror'));
});

const stockSrc = between(admin, 'const sized = c', '/* every sellable unit') + between(admin, 'const colorNo', 'const vLabel') + between(admin, 'function moveStock', 'function gErr')
  + between(admin, 'function mergeStock', 'let saving') + between(admin, 'function moveOrderStock', '/* one transaction for every order change');
const { mergeStock, moveOrderStock } = new Function(stockSrc + ';return { mergeStock, moveOrderStock }')();
const col = (no, sizeStock) => ({ name: 'C' + no, hex: '#00000' + no, no, sizeStock, stock: Object.values(sizeStock).reduce((a, b) => a + b, 0) });
test('product save keeps sales made while the form was open', () => {
  const [c] = mergeStock([col(1, { M: 5, L: 5 })], [col(1, { M: 3, L: 5 })], [col(1, { M: 5, L: 9, XL: 2 })]);
  assert.deepEqual(c.sizeStock, { M: 3, L: 9, XL: 2 });
  assert.equal(c.stock, 14);
});
test('product save refuses when a colour appeared elsewhere', () => {
  assert.throws(() => mergeStock([col(1, { M: 1 })], [col(1, { M: 1 }), col(2, { M: 1 })], [col(1, { M: 1 })]), /another device/);
});

/* applyOrder against an in-memory store */
function shop(order, colors) {
  const db = { 'orders/o': order, 'products/p': { colors } };
  const fs_ = {
    doc: (_, c, id) => c + '/' + id, serverTimestamp: () => 0,
    runTransaction: async (_, f) => {
      const writes = [];
      const r = await f({ get: async k => ({ id: k.split('/')[1], exists: () => k in db, data: () => plain(db[k]) }), update: (k, v) => writes.push([k, v]), set: (k, v) => writes.push([k, v]) });
      writes.forEach(([k, v]) => { db[k] = { ...db[k], ...v }; });
      return r;
    },
  };
  const src = stockSrc + between(admin, 'async function applyOrder', 'const findOrder');
  const apply = new Function('R', 'RC', 'fs', src + ';return applyOrder')(R, { db: null, user: null }, fs_);
  const seen = () => ({ _id: 'o', ...db['orders/o'] });
  return { db, seen, to: (st, from = seen()) => apply(from, { st, pay: null }), left: () => db['products/p'].colors[0].stock };
}
const sold = x => ({ orderId: 'o', status: 'Pending Verification', customer: { phone: '9876543210' }, items: [{ id: 'p', name: 'Tee', color: 'C1', size: 'M', qty: 2 }], ...x });
test('cancel, re-open, cancel returns the pieces once', async () => {
  const s = shop(sold(), [col(1, { M: 10 })]);
  await s.to('Cancelled'); assert.equal(s.left(), 12);
  await s.to('Payment Confirmed'); assert.equal(s.left(), 10);
  await s.to('Cancelled'); assert.equal(s.left(), 12);
});
test('a second device with an old view cannot restock again', async () => {
  const s = shop(sold(), [col(1, { M: 10 })]), stale = s.seen();
  await s.to('Cancelled');
  await assert.rejects(s.to('Cancelled', stale), /another device/);
  assert.equal(s.left(), 12);
});
test('orders cancelled before this release count as already restocked', async () => {
  const s = shop(sold({ status: 'Cancelled' }), [col(1, { M: 10 })]);
  await s.to('Payment Confirmed'); assert.equal(s.left(), 8);
});
test('re-opening fails when the pieces are gone', async () => {
  const s = shop(sold({ status: 'Cancelled' }), [col(1, { M: 1 })]);
  await assert.rejects(s.to('Payment Confirmed'), /Only 1 left/);
  assert.equal(s.db['orders/o'].status, 'Cancelled');
});
test('cancelling says so when a colour no longer exists', async () => {
  const s = shop(sold(), [col(2, { M: 1 })]);
  assert.match(await s.to('Cancelled'), /NOT restocked/);
});
