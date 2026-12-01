const c = require('../lib/core');
module.exports = c.wrap(async (q, r) => {
  const p = (await c.hall('products')).filter(x => x.active).map(({ sku, game, name, price }) => ({ sku, game, name, price }));
  r.json(p);
});
