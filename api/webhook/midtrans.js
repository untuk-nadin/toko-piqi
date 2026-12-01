const c = require('../../lib/core'), crypto = require('crypto');
module.exports = c.wrap(async (q, r) => {
  const b = q.body || {};
  const sig = crypto.createHash('sha512').update(b.order_id + b.status_code + b.gross_amount + c.E.MIDTRANS_SERVER_KEY).digest('hex');
  if (sig !== b.signature_key) return r.status(403).end();
  const o = await c.hget('orders', b.order_id);
  if (o && ['settlement', 'capture'].includes(b.transaction_status) && Number(b.gross_amount) === o.price) await c.markPaid(o);
  r.status(200).end('ok');
});
