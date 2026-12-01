const crypto = require('crypto'), E = process.env;
const U = E.KV_REST_API_URL || E.UPSTASH_REDIS_REST_URL, K = E.KV_REST_API_TOKEN || E.UPSTASH_REDIS_REST_TOKEN;
const R = async (...c) => {
  if (!U) throw new Error('Database belum terhubung (Upstash Redis)');
  const r = await fetch(U, { method: 'POST', headers: { Authorization: 'Bearer ' + K }, body: JSON.stringify(c) });
  const d = await r.json(); if (d.error) throw new Error(d.error); return d.result;
};
const J = s => (s ? JSON.parse(s) : null);
const hall = async k => { const a = (await R('HGETALL', k)) || [], o = []; for (let i = 1; i < a.length; i += 2) o.push(J(a[i])); return o; };
const hget = async (k, f) => J(await R('HGET', k, f));
const hset = (k, f, v) => R('HSET', k, f, JSON.stringify(v));
const saveOrder = o => hset('orders', o.id, o);
const md5 = s => crypto.createHash('md5').update(s).digest('hex');
const LIVE = !!(E.DIGIFLAZZ_USER && E.DIGIFLAZZ_KEY);

// ---- Auth admin (token bertanda tangan, tanpa session di memori) ----
const sign = p => crypto.createHmac('sha256', E.TOKEN_SECRET || '').update(p).digest('hex');
const mkToken = () => { const e = Date.now() + 12 * 3600e3; return e + '.' + sign(String(e)); };
const okToken = t => {
  if (!E.TOKEN_SECRET) return false;
  const [e, s] = String(t || '').split('.');
  return !!s && s.length === 64 && Date.now() < +e && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(sign(e)));
};

// ---- Supplier Digiflazz ----
async function digi(path, body) {
  const r = await fetch('https://api.digiflazz.com/v1/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return (await r.json()).data;
}
const trx = o => digi('transaction', {
  username: E.DIGIFLAZZ_USER, buyer_sku_code: o.sku, customer_no: o.target,
  ref_id: o.ref || o.id, sign: md5(E.DIGIFLAZZ_USER + E.DIGIFLAZZ_KEY + (o.ref || o.id))
});
function applyStatus(o, d) {
  if (!d) return;
  o.sn = d.sn || o.sn; o.log = d.message || '';
  o.status = d.status === 'Sukses' ? 'SUCCESS' : d.status === 'Gagal' ? 'FAILED' : 'PENDING';
}
async function fulfill(o) {
  o.status = 'PROCESSING'; o.log = 'Mengirim ke supplier'; await saveOrder(o);
  try {
    if (!LIVE) { o.status = 'SUCCESS'; o.sn = 'SIMULASI-' + Date.now(); o.log = 'Mode simulasi'; }
    else applyStatus(o, await trx(o));
  } catch (e) { o.log = 'Error: ' + e.message; o.status = 'PENDING'; }
  o.checkedAt = Date.now(); await saveOrder(o);
}
async function checkPending(o, minAge = 15000) {
  if (!LIVE || !['PENDING', 'PROCESSING'].includes(o.status) || Date.now() - (o.checkedAt || 0) < minAge) return o;
  try { applyStatus(o, await trx(o)); } catch {}
  o.checkedAt = Date.now(); await saveOrder(o); return o;
}
async function markPaid(o) {
  if (o.status !== 'UNPAID') return;
  if (!(await R('SET', 'lock:' + o.id, '1', 'NX', 'EX', 300))) return; // cegah webhook ganda
  o.paidAt = Date.now(); await fulfill(o);
}

// ---- Pembayaran Midtrans ----
async function createPayment(o) {
  if (E.PAYMENT_MODE !== 'midtrans') return;
  const host = E.MIDTRANS_SANDBOX === 'false' ? 'app.midtrans.com' : 'app.sandbox.midtrans.com';
  const r = await fetch(`https://${host}/snap/v1/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(E.MIDTRANS_SERVER_KEY + ':').toString('base64') },
    body: JSON.stringify({
      transaction_details: { order_id: o.id, gross_amount: o.price },
      item_details: [{ id: o.sku, price: o.price, quantity: 1, name: o.name.slice(0, 50) }],
      callbacks: { finish: (E.BASE_URL || '') + '/?order=' + o.id }
    })
  });
  const d = await r.json();
  if (!d.redirect_url) throw new Error(d.error_messages?.join(', ') || 'Gagal membuat pembayaran');
  o.payUrl = d.redirect_url;
}

const wrap = fn => async (q, r) => { try { await fn(q, r); } catch (e) { r.status(500).json({ error: e.message }); } };
const raw = q => new Promise(res => { let b = ''; q.on('data', c => (b += c)); q.on('end', () => res(b)); });

module.exports = { E, R, J, hall, hget, hset, saveOrder, md5, LIVE, mkToken, okToken, digi, applyStatus, fulfill, checkPending, markPaid, createPayment, wrap, raw };
