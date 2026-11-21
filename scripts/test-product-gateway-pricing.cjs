const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
};

const { createProductBodySchema, updateProductBodySchema } = require('../packages/shared-types/src');
const { gatewayQuoteSchema, productGatewayFees, productGatewayPolicy } = require('../apps/backend/src/payments/product-gateway-pricing');
const { productGatewayOptions } = require('../src/lib/product-gateways');

const firstId = 'f36be294-eb57-4e01-a89e-85d93abf0052';
const secondId = 'fe78364f-f411-4d24-99d2-663876b20c15';
const first = { id: firstId, digipayEnabled: true, digipayFeePercent: 5.25, torobPayEnabled: false, torobPayFeePercent: null };
const second = { id: secondId, digipayEnabled: true, digipayFeePercent: 0, torobPayEnabled: true, torobPayFeePercent: null };
const global = { enabled: true, priceIncreasePercent: 10 };
const db = {
  product: { findMany: async () => [first, second] },
  campaign: { findMany: async () => [{ id: 'legacy-campaign', product: second }] },
};

test('product updates keep disabled, zero and inherited gateway settings distinct', () => {
  const settings = { digipayEnabled: false, digipayFeePercent: 5.25, torobPayEnabled: true, torobPayFeePercent: null };
  assert.deepEqual(updateProductBodySchema.parse(settings), settings);
  assert.equal(createProductBodySchema.parse({ ...settings, digipayFeePercent: 0, titleFa: 'بازی', publisherId: firstId }).digipayFeePercent, 0);
  assert.equal(updateProductBodySchema.safeParse({ torobPayFeePercent: 5.251 }).success, false);
  assert.deepEqual(productGatewayPolicy(second, 'torob_pay', global), global);
  assert.equal(productGatewayPolicy(second, 'digipay', { ...global, enabled: false }).enabled, false);
});

test('mixed carts use each product rate and restrict each gateway independently', async () => {
  const items = [{ productId: firstId, baseToman: 100000n }, { productId: secondId, baseToman: 300000n }];
  const fees = await productGatewayFees(db, 'digipay', global, items, 40000n);
  assert.deepEqual(fees, { total: 4725n, lines: [4725n, 0n], priceIncreasePercent: 1.31 });
  assert.equal(await productGatewayFees(db, 'torob_pay', global, items, 40000n), null);
  const legacyLine = [{ productId: 'legacy-campaign', baseToman: 300000n }];
  assert.equal(await productGatewayFees(db, 'torob_pay', global, legacyLine, 0n), null);
  assert.equal((await productGatewayFees(db, 'torob_pay', global, legacyLine, 10000n, true))?.total, 29000n);
});

test('checkout validates subtotals and the product preview displays the rounded fee', async () => {
  const items = [{ productId: firstId, baseToman: 12345 }];
  assert.equal(gatewayQuoteSchema.safeParse({ items, goodsToman: 1, shippingToman: 0, discountToman: 0 }).success, false);
  assert.equal(gatewayQuoteSchema.safeParse({ items, goodsToman: 12345, shippingToman: 0, discountToman: 0 }).success, true);
  const game = { paymentGateways: { digipay: 5.25 } };
  const options = productGatewayOptions(game, items[0].baseToman);
  const fees = await productGatewayFees(db, 'digipay', global, [{ productId: firstId, baseToman: 12345n }], 0n);
  assert.deepEqual(options, [{ id: 'digipay', name: 'دیجی‌پی', percent: 5.25, feeToman: Number(fees?.total), totalToman: 12993 }]);
});
