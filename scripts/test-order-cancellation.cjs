// Offline regressions: exercise the real services without any user database.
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
const customer = { id: 'user', roles: ['customer'], permissions: [] };
const roleless = { ...customer, roles: [] };
const admin = { id: 'admin', roles: ['admin'], permissions: [] };

async function main() {
  for (const orderStatus of ['cancelled', 'refunded']) {
    for (const paymentStatus of ['pending', 'rejected', 'partially_paid']) {
      let writes = 0;
      const order = {
        id: 'order', customerId: 'customer', orderStatus, paymentStatus,
        customer: { userId: customer.id }, items: [], payments: [],
      };
      const installment = { id: 'installment', orderId: order.id, status: 'pending', order };
      const queries = [];
      const db = {
        order: { findUnique: async () => order, count: async () => 0, findMany: async ({ where }) => { queries.push(where); return []; } },
        customer: { findUnique: async () => ({ id: 'customer' }) },
        paymentInstallment: {
          findUnique: async () => installment,
          updateMany: async () => ({ count: 0 }), count: async () => 0,
          findMany: async ({ where }) => { queries.push(where); return []; },
        },
        $transaction: async () => { writes++; throw new Error('a closed order reached a write transaction'); },
      };
      const orders = new OrdersService(db, {}, {}, {}, {}, {}, {}, {});
      const installments = new InstallmentsService(db, {}, {}, {}, {});
      await assert.rejects(orders.uploadReceipt('order', { receiptImageUrl: '/receipt.jpg' }, customer), /لغو|مسترد/);
      await assert.rejects(orders.verifyReceipt('order', { action: 'approve' }, admin), /لغو|مسترد/);
      for (const status of ['pending', 'overdue', 'rejected']) {
        installment.status = status;
        await assert.rejects(installments.pay('installment', { receiptImageUrl: '/receipt.jpg' }, customer), /لغو|مسترد/);
      }
      installment.status = 'under_review';
      await assert.rejects(installments.verify('installment', { action: 'approve' }, admin), /لغو|مسترد/);
      installment.status = 'pending';
      await assert.rejects(installments.update('installment', { markPaid: true }, admin), /لغو|مسترد/);
      assert.equal(writes, 0, 'closed orders never create payments, cashback or stock movements');

      if (orderStatus === 'cancelled') {
        for (const user of [customer, roleless]) {
          await assert.rejects(orders.get('order', user), /سفارش یافت نشد/);
          await assert.rejects(installments.get('installment', user), /قسط یافت نشد/);
          await orders.myOrders({ orderStatus: 'cancelled' }, user);
          assert.deepEqual(queries.at(-1).AND, [{ orderStatus: { not: 'cancelled' } }]);
          await installments.list({ orderId: 'order' }, user);
          assert.equal(queries.at(-1).AND[0].order.orderStatus.not, 'cancelled');
          await installments.overdue({}, user);
          assert.equal(queries.at(-1).AND[0].order.orderStatus.not, 'cancelled');
        }
        assert.equal((await orders.get('order', admin)).id, 'order', 'admin retains archive access');
        assert.equal((await installments.get('installment', admin)).id, 'installment');
        order.customerId = 'other';
        await assert.rejects(orders.get('order', roleless), /دسترسی غیرمجاز/);
      }
    }
  }

  // Manual customer creation is idempotent and never overwrites an account's
  // identity when an admin types a phone number already on file.
  let user = null, customerRow = null, userCreates = 0, customerCreates = 0;
  const audit = [];
  const db = {
    user: {
      findFirst: async () => user,
      create: async ({ data }) => { userCreates++; return user = { id: 'new-user', ...data }; },
    },
    customer: {
      findUnique: async () => customerRow,
      create: async () => { customerCreates++; return customerRow = { id: 'new-customer' }; },
    },
  };
  const orders = new OrdersService(db, { write: async entry => audit.push(entry) }, {}, {}, {}, {}, {}, {});
  const created = await orders.createCustomerForOrder({ phone: '09123456789', fullName: 'مشتری جدید' }, admin);
  const reused = await orders.createCustomerForOrder({ phone: '09123456789', fullName: 'نام دیگر' }, admin);
  assert.equal(created.customerId, reused.customerId);
  assert.equal(reused.fullName, 'مشتری جدید');
  assert.equal(userCreates, 1);
  assert.equal(customerCreates, 1);
  assert(audit.every(entry => entry.actor.id === 'admin'));
  console.log('Order cancellation checks passed: payment guards, customer/roleless access, installment queues, admin archive and manual customer reuse.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
