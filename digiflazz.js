const c = require('../../lib/core'), crypto = require('crypto');
module.exports = c.wrap(async (q, r) => {
  const body = await c.raw(q); // body mentah untuk verifikasi signature
  const exp = 'sha1=' + crypto.createHmac('sha1', c.E.DIGIFLAZZ_WEBHOOK_SECRET || '').update(body).digest('hex');
  if (q.headers['x-hub-signature'] !== exp) return r.status(403).end();
  const d = (JSON.parse(body || '{}')).data;
  const base = d && String(d.ref_id || '').replace(/R\d+$/, '');
  const o = base && (await c.hget('orders', base));
  if (o) { c.applyStatus(o, d); await c.saveOrder(o); }
  r.status(200).end('ok');
});
