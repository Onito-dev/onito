// Offline regressions for publisher accounts buying as customers.
const ts = require('typescript');
const fs = require('node:fs');
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
require('reflect-metadata');
const assert = require('node:assert/strict');
const { OrdersService } = require('../apps/backend/src/orders/orders.service.ts');
const { InstallmentsService } = require('../apps/backend/src/installments/installments.service.ts');
const buyer = { id: 'publisher-user', publisherId: 'buyer-publisher', roles: ['publisher'], permissions: ['orders.read'] };
const seller = { ...buyer, id: 'seller-user', publisherId: 'seller-publisher' };
const unrelated = { ...buyer, id: 'unrelated-user', publisherId: 'unrelated-publisher' };

async function main() {
  const order = {
    id: 'order', customerId: 'buyer-customer', parentOrderId: null,
    orderStatus: 'pending', customer: { userId: buyer.id },
    items: [{ product: { publisherId: seller.publisherId } }], payments: [],
  };
  const installment = { id: 'installment', order };
  const db = {
    order: { findUnique: async () => order },
    orderItem: { findFirst: async ({ where }) => where.product.publisherId === seller.publisherId ? { id: 'line' } : null },
    paymentInstallment: { findUnique: async () => installment },
    customer: { findUnique: async () => ({ id: 'buyer-customer' }) },
  };
  const orders = new OrdersService(db, {}, {}, {}, {}, {}, {}, {});
  const installments = new InstallmentsService(db, {}, {}, {}, {});
  assert.equal((await orders.get('order', buyer)).id, 'order', 'publisher can read a personal purchase from another publisher');
  assert.equal((await orders.get('order', { ...buyer, permissions: [] })).id, 'order', 'personal purchases require no operator permissions');
  assert.equal((await installments.get('installment', buyer)).id, 'installment', 'buyer can read their installment');
  assert.equal((await orders.get('order', seller)).id, 'order', 'seller keeps access to their sales');
  assert.equal((await installments.get('installment', seller)).id, 'installment', 'seller keeps installment access');
  await assert.rejects(orders.get('order', unrelated), /دسترسی غیرمجاز/);
  await assert.rejects(installments.get('installment', unrelated), /دسترسی غیرمجاز/);
  await assert.rejects(orders.uploadReceipt('order', { receiptImageUrl: '/receipt.jpg' }, seller), /فقط مالک سفارش/);
  await assert.rejects(orders.verifyReceipt('order', { action: 'approve' }, buyer), /دسترسی غیرمجاز/);
  order.orderStatus = 'cancelled';
  await assert.rejects(orders.get('order', buyer), /سفارش یافت نشد/);
  await assert.rejects(installments.get('installment', buyer), /قسط یافت نشد/);
  console.log('Publisher customer access regressions passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
