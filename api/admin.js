const c = require('../lib/core');
module.exports = c.wrap(async (q, r) => {
  const a = q.query.a, E = c.E;
  if (a === 'login') {
    const { user, pass } = q.body || {};
    if (user === E.ADMIN_USER && pass === E.ADMIN_PASS && E.ADMIN_PASS && E.TOKEN_SECRET) return r.json({ token: c.mkToken() });
    return r.status(401).json({ error: 'Login salah / TOKEN_SECRET belum diisi' });
  }
  if (!c.okToken(q.headers['x-token'])) return r.status(401).json({ error: 'unauthorized' });
  const b = q.body || {};
  switch (a) {
    case 'orders': return r.json((await c.hall('orders')).sort((x, y) => y.createdAt - x.createdAt).slice(0, 200));
    case 'products': return r.json((await c.hall('products')).sort((x, y) => (x.game + x.name).localeCompare(y.game + y.name)));
    case 'retry': {
      const o = await c.hget('orders', q.query.id);
      if (!o || !['FAILED', 'PENDING', 'PAID'].includes(o.status)) return r.status(400).json({ error: 'tidak bisa' });
      if (o.status === 'FAILED') o.ref = o.id + 'R' + ((o.tries = (o.tries || 0) + 1)); // ref_id baru agar supplier memproses ulang
      await c.fulfill(o); return r.json(o);
    }
    case 'price': {
      const p = await c.hget('products', q.query.sku); if (!p) return r.status(404).end();
      if (b.price != null) p.price = Math.max(0, Math.round(b.price));
      if (b.active != null) p.active = !!b.active;
      await c.hset('products', p.sku, p); return r.json(p);
    }
    case 'seed': {
      if (c.LIVE) return r.status(400).json({ error: 'Mode live: gunakan Sync' });
      const s = [['ml86', 'Mobile Legends', '86 Diamonds', 22000], ['ml172', 'Mobile Legends', '172 Diamonds', 43000], ['ff70', 'Free Fire', '70 Diamonds', 11500]];
      for (const [sku, game, name, price] of s) await c.hset('products', sku, { sku, game, name, cost: price, price, active: true });
      return r.json({ ok: true });
    }
    case 'sync': {
      if (!c.LIVE) return r.status(400).json({ error: 'Isi DIGIFLAZZ_USER & DIGIFLAZZ_KEY di Environment Variables' });
      const mk = Number(b.markup ?? 5);
      const list = await c.digi('price-list', { cmd: 'prepaid', username: E.DIGIFLAZZ_USER, sign: c.md5(E.DIGIFLAZZ_USER + E.DIGIFLAZZ_KEY + 'pricelist') });
      if (!Array.isArray(list)) return r.status(502).json({ error: 'Respon supplier tidak valid', detail: list });
      const ex = {}; (await c.hall('products')).forEach(p => (ex[p.sku] = p));
      const rows = []; let n = 0;
      for (const i of list.filter(x => x.category === 'Games' && x.buyer_product_status && x.seller_product_status)) {
        let p = ex[i.buyer_sku_code];
        if (p) p.cost = i.price;
        else { n++; p = { sku: i.buyer_sku_code, game: i.brand, name: i.product_name, cost: i.price, price: Math.ceil(i.price * (1 + mk / 100)), active: true }; }
        rows.push(i.buyer_sku_code, JSON.stringify(p));
      }
      for (let k = 0; k < rows.length; k += 200) await c.R('HSET', 'products', ...rows.slice(k, k + 200));
      return r.json({ added: n, total: rows.length / 2 });
    }
    case 'sessions': return r.json((await c.hall('chatmeta')).sort((x, y) => y.updated - x.updated).slice(0, 100));
    case 'chat': {
      const from = +q.query.from || 0, l = (await c.R('LRANGE', 'chat:' + q.query.sid, from, -1)) || [];
      return r.json({ msgs: l.map(c.J), next: from + l.length });
    }
    case 'reply': {
      const t = String(b.text || '').trim().slice(0, 500); if (!t) return r.json({ ok: true });
      await c.R('RPUSH', 'chat:' + q.query.sid, JSON.stringify({ from: 'admin', text: t, t: Date.now() }));
      const m = (await c.hget('chatmeta', q.query.sid)) || { sid: q.query.sid };
      m.updated = Date.now(); m.last = '(admin) ' + t; await c.hset('chatmeta', m.sid, m);
      return r.json({ ok: true });
    }
  }
  r.status(400).json({ error: 'aksi tidak dikenal' });
});
