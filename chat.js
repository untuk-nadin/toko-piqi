const c = require('../lib/core');
module.exports = c.wrap(async (q, r) => {
  const sid = String(q.query.sid || '').replace(/[^\w-]/g, '').slice(0, 40);
  if (!sid) return r.status(400).json({ error: 'sid' });
  if (q.method === 'POST') {
    const t = String((q.body || {}).text || '').trim().slice(0, 500); if (!t) return r.json({ ok: true });
    const m = { from: 'user', text: t, t: Date.now() };
    await c.R('RPUSH', 'chat:' + sid, JSON.stringify(m));
    await c.hset('chatmeta', sid, { sid, updated: m.t, last: t });
    return r.json({ ok: true });
  }
  const from = +q.query.from || 0;
  const l = (await c.R('LRANGE', 'chat:' + sid, from, -1)) || [];
  r.json({ msgs: l.map(c.J), next: from + l.length });
});
