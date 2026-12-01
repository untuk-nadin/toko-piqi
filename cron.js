const c = require('../lib/core');
module.exports = c.wrap(async (q, r) => {
  if (c.E.CRON_SECRET && q.headers.authorization !== 'Bearer ' + c.E.CRON_SECRET) return r.status(401).end();
  const list = (await c.hall('orders')).filter(o => ['PENDING', 'PROCESSING'].includes(o.status));
  for (const o of list) await c.checkPending(o, 0);
  r.json({ checked: list.length });
});
