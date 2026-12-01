const c = require('../lib/core'), crypto = require('crypto');
module.exports = c.wrap(async (q, r) => {
  const { id, pay } = q.query;
  if (q.method === 'GET') { // status order
    let o = await c.hget('orders', id); if (!o) return r.status(404).json({ error: 'Tidak ditemukan' });
    o = await c.checkPending(o);
    return r.json({ id: o.id, name: o.name, price: o.price, status: o.status, sn: o.sn, target: o.target });
  }
  if (pay) { // simulasi bayar (hanya mode demo)
    if (c.E.PAYMENT_MODE === 'midtrans') return r.status(403).json({ error: 'forbidden' });
    const o = await c.hget('orders', pay); if (!o) return r.status(404).end();
    await c.markPaid(o); return r.json({ ok: true });
  }
  const { sku, userId, zoneId } = q.body || {};
  const p = await c.hget('products', sku);
  if (!p || !p.active || !userId) return r.status(400).json({ error: 'Data tidak valid' });
  const o = {
    id: 'TP' + Date.now() + crypto.randomInt(100, 999), sku, game: p.game, name: p.name, price: p.price,
    target: String(userId).trim() + String(zoneId || '').trim(), status: 'UNPAID', createdAt: Date.now()
  };
  try { await c.createPayment(o); } catch (e) { return r.status(502).json({ error: e.message }); }
  await c.saveOrder(o);
  r.json({ id: o.id, payUrl: o.payUrl || null, demo: c.E.PAYMENT_MODE !== 'midtrans' });
});
