const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};
require('reflect-metadata');
const { CustomersService } = require('../apps/backend/src/customers/customers.service.ts');
const { CustomersController } = require('../apps/backend/src/customers/customers.controller.ts');
const { updateCustomerBodySchema, createCustomerAddressBodySchema } = require('@onito/shared-types');
const admin = { id: 'admin', roles: ['admin'], permissions: [] };
const publisher = { id: 'publisher-user', roles: ['publisher'], publisherId: 'publisher', permissions: ['orders.read', 'orders.update'] };
const addressBody = { recipientName: 'گیرنده', phone: '09123456789', province: 'تهران', city: 'تهران', postalCode: '1234567890', fullAddress: 'خیابان اول' };

async function main() {
  const addresses = [];
  const audits = [];
  let lastCustomerWhere;
  let lastListWhere;
  let lastOrderWhere;
  let profileUpdate;
  const db = {
    customer: {
      findFirst: async ({ where }) => {
        lastCustomerWhere = where;
        return where.id === 'customer' ? { id: 'customer', userId: 'buyer' } : null;
      },
      findUnique: async ({ include }) => {
        if (include) lastOrderWhere = include.orders.where;
        return { id: 'customer', userId: 'buyer', addresses, orders: [] };
      },
      findMany: async ({ where }) => { lastListWhere = where; return []; },
      count: async () => 0,
      update: async ({ data }) => { profileUpdate = data; return { id: 'customer' }; },
    },
    customerAddress: {
      findMany: async ({ where }) => addresses.filter(a => a.customerId === where.customerId),
      count: async ({ where }) => addresses.filter(a => a.customerId === where.customerId).length,
      findFirst: async ({ where }) => addresses.find(a => a.id === where.id && (where.customerId ? a.customerId === where.customerId : where.customer?.userId === 'buyer')),
      updateMany: async ({ where, data }) => addresses.filter(a => a.customerId === where.customerId).forEach(a => Object.assign(a, data)),
      create: async ({ data }) => { const a = { ...data, id: `address-${addresses.length}` }; addresses.push(a); return a; },
      update: async ({ where, data }) => { const a = addresses.find(a => a.id === where.id); Object.assign(a, data); return a; },
    },
    $transaction: async callback => callback(db),
  };
  const service = new CustomersService(db, { write: async entry => audits.push(entry) });
  const first = await service.createAddress('customer', addressBody, admin, '127.0.0.1');
  assert.equal(first.isDefault, true, 'first address defaults automatically');
  addresses.push({ ...addressBody, id: 'foreign-address', customerId: 'other', isDefault: true });
  const second = await service.createAddress('customer', { ...addressBody, fullAddress: 'خیابان دوم', isDefault: true }, publisher);
  assert.equal(first.isDefault, false);
  assert.equal(second.isDefault, true);
  assert.equal(addresses[1].isDefault, true, 'other customer defaults stay untouched');
  assert.equal(lastCustomerWhere.orders.some.items.some.product.publisherId, publisher.publisherId);
  await service.updateAddress('customer', first.id, { city: 'کرج', isDefault: true }, publisher);
  assert.equal(first.city, 'کرج');
  assert.equal(second.isDefault, false);
  await assert.rejects(service.updateAddress('customer', 'foreign-address', { city: 'شیراز' }, admin), /آدرس یافت نشد/);
  await assert.rejects(service.createAddress('unrelated', addressBody, publisher), /مشتری یافت نشد/);
  await assert.rejects(service.update('customer', { fullName: 'نام' }, { ...publisher, permissions: ['orders.read'] }), /دسترسی غیرمجاز/);
  await assert.rejects(service.list({}, { ...publisher, publisherId: undefined }), /دسترسی غیرمجاز/);
  await assert.rejects(service.list({}, { id: 'staff', roles: [], permissions: ['orders.read'] }), /دسترسی غیرمجاز/);
  await service.list({ search: 'نام' }, publisher);
  assert.equal(lastListWhere.orders.some.items.some.product.publisherId, publisher.publisherId);
  assert.ok(lastListWhere.user.OR.length);
  await service.get('customer', publisher);
  assert.equal(lastOrderWhere.items.some.product.publisherId, publisher.publisherId);
  const profile = updateCustomerBodySchema.parse({ fullName: 'نام جدید', phone: '۰۹۱۲۳۴۵۶۷۸۹', email: null, internalNotes: 'یادداشت' });
  assert.equal(profile.phone, '09123456789');
  await service.update('customer', profile, admin);
  assert.equal(profileUpdate.user.update.fullName, profile.fullName);
  assert.equal(profileUpdate.user.update.email, null);
  assert.equal(profileUpdate.internalNotes, profile.internalNotes);
  db.customer.update = async () => { throw { code: 'P2002' }; };
  await assert.rejects(service.update('customer', { phone: '09123456789' }, admin), /قبلاً/);
  await service.updateMyAddress(first.id, { title: 'خانه' }, { id: 'buyer', roles: ['customer'], permissions: [] });
  await assert.rejects(service.updateMyAddress(first.id, { title: 'خانه' }, { id: 'stranger', roles: [], permissions: [] }), /آدرس یافت نشد/);
  assert.equal(createCustomerAddressBodySchema.safeParse({ ...addressBody, city: '' }).success, false);
  assert.equal(updateCustomerBodySchema.safeParse({ phone: '123' }).success, false);
  assert.equal(audits[0].actor.id, admin.id);
  assert.equal(audits[0].ip, '127.0.0.1');
  assert.equal(audits.at(-1).entityId, first.id);
  assert.deepEqual(Reflect.getMetadata('onito:permissions', CustomersController.prototype.createAddress), ['customers.update', 'orders.update']);
  console.log('Customer profile/address management regressions passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
