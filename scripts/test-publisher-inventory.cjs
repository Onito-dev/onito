// Offline regressions: publisher warehouse ownership and stock adjustments.
const ts = require('typescript');
const fs = require('node:fs');
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
require('reflect-metadata');
const assert = require('node:assert/strict');
const { InventoryService } = require('../apps/backend/src/inventory/inventory.service.ts');
const publisher = { id: 'user', roles: ['publisher'], publisherId: 'publisher', permissions: ['inventory.read', 'inventory.adjust'] };

async function main() {
  const stock = { currentStock: 10, reservedStock: 3, minimumStock: 2 };
  const ledger = [];
  const audits = [];
  let writes = 0;
  const own = { id: 'own', publisherId: 'publisher', titleFa: 'محصول من', slug: 'own', inventory: stock };
  const foreign = { ...own, id: 'foreign', publisherId: 'other' };
  const db = {
    product: {
      findMany: async ({ where }) => {
        assert.equal(where.publisherId, publisher.publisherId);
        return [own];
      },
      findUnique: async ({ where }) => where.id === own.id ? own : foreign,
    },
    inventory: {
      findUnique: async () => stock,
      update: async ({ data }) => { writes++; return Object.assign(stock, data); },
    },
    inventoryTransaction: {
      create: async ({ data }) => { ledger.push(data); return data; },
      findMany: async ({ where }) => {
        assert.equal(where.product.product.publisherId, publisher.publisherId);
        return ledger;
      },
      count: async ({ where }) => {
        assert.equal(where.product.product.publisherId, publisher.publisherId);
        return ledger.length;
      },
    },
    $transaction: async (fn) => fn(db),
  };
  const service = new InventoryService(db, { write: async (entry) => audits.push(entry) });
  assert.equal((await service.list({}, publisher)).data[0].productId, 'own');
  await service.transactions({}, publisher);
  assert.equal((await service.get('own', publisher)).product.id, 'own');
  await assert.rejects(service.get('foreign', publisher), /محصول یافت نشد/);
  const added = await service.adjust('own', { quantity: 5, reason: 'ورود کالا' }, publisher);
  assert.equal(added.currentStock, 15);
  assert.equal(added.availableStock, 12);
  assert.equal(ledger[0].actorId, publisher.id);
  assert.equal(ledger[0].kind, 'added');
  await service.adjust('own', { quantity: -2 }, publisher);
  assert.equal(stock.currentStock, 13);
  await service.bulkAdjust({ items: [{ productId: 'own', mode: 'set', quantity: 8, minimumStock: 4 }] }, publisher);
  assert.equal(stock.currentStock, 8);
  assert.equal(stock.minimumStock, 4);
  assert.equal(stock.reservedStock, 3);
  assert.equal(audits.length, 3);
  const writesBefore = writes;
  await assert.rejects(service.adjust('own', { mode: 'set', quantity: 2 }, publisher), /رزروشده/);
  await assert.rejects(service.adjust('foreign', { quantity: 1 }, publisher), /تعلق ندارد/);
  await assert.rejects(service.bulkAdjust({ items: [
    { productId: 'own', quantity: 1 }, { productId: 'foreign', quantity: 1 },
  ] }, publisher), /تعلق ندارد/);
  assert.equal(writes, writesBefore, 'rejected bulk must not partially update stock');
  const unlinked = { ...publisher, publisherId: undefined };
  for (const operation of [
    () => service.list({}, unlinked),
    () => service.transactions({}, unlinked),
    () => service.get('own', unlinked),
    () => service.adjust('own', { quantity: 1 }, unlinked),
    () => service.bulkAdjust({ items: [{ productId: 'own', quantity: 1 }] }, unlinked),
  ]) await assert.rejects(operation(), /به ناشری متصل نیست/);
  assert.equal(writes, writesBefore);
  console.log('Publisher inventory regressions passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
