// Offline regression of the actual storefront cart handler and checkout pricing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};
const { calculateInstallmentBreakdown } = require('../src/lib/utils.ts');
const { buildCartLines, lineBaseToman } = require('../src/lib/pricing.ts');

const source = ts.createSourceFile('App.tsx', fs.readFileSync('src/App.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let handler;
function find(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'handleAddGameToCart') handler = node.initializer;
  ts.forEachChild(node, find);
}
find(source);
assert.ok(handler, 'exercise the real add-to-cart handler');
let cart = [];
const context = vm.createContext({
  cart,
  setCart: next => { cart = typeof next === 'function' ? next(cart) : next; context.cart = cart; },
  showToast() {}, setIsCartOpen() {}, calculateInstallmentBreakdown,
});
const code = ts.transpileModule(`const add = ${handler.getText(source)};`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const add = vm.runInContext(code + '\nadd;', context);
const game = {
  id: 'game', titleFa: 'بازی', images: { cover: '' }, vendorId: 'publisher',
  inStock: true, priceToman: 100000, editions: [], cashbackPercent: 7,
};
const a = { addonId: 'a', titleFa: 'افزودنی اول', priceToman: 20000 };
const b = { addonId: 'b', titleFa: 'افزودنی دوم', priceToman: 30000 };

add(game, undefined, undefined, 2, [a]);
assert.equal(cart.length, 1);
assert.equal(cart[0].selectedAddons[0].addonId, 'a');
assert.equal(cart[0].unitPriceToman, 100000, 'base unit price must exclude extras');
assert.equal(cart[0].addonsTotalPriceToman, 20000);
assert.equal(lineBaseToman(cart[0]), 220000, 'extras are charged once per line even for multiple games');

add(game);
add(game, undefined, undefined, 1, [b]);
add(game, undefined, undefined, 1, [a, b]);
assert.equal(cart.length, 4, 'different selections must remain separate');
add(game, undefined, undefined, 1, [b, a]);
assert.equal(cart.length, 4, 'selection order must not create a different line');
assert.equal(cart[3].quantity, 2);
assert.equal(lineBaseToman(cart[3]), 250000);

const plan = { id: 'plan', title: 'دو قسط', installmentCount: 2, interestRatePercent: 10 };
add(game, undefined, plan, 2, [a]);
assert.equal(cart.length, 5, 'payment plans must remain separate');
const financed = cart[4];
const expected = calculateInstallmentBreakdown(220000, plan);
assert.equal(financed.totalPayableToman, expected.totalPayableToman);
assert.equal(financed.advancePayableTodayToman, expected.advancePayableTodayToman);
const checkout = buildCartLines([financed], () => plan)[0];
assert.equal(checkout.baseToman, 220000);
assert.equal(checkout.breakdown.totalPayableToman, financed.totalPayableToman);
assert.equal(checkout.item.selectedAddons[0].addonId, 'a', 'checkout keeps the backend addon id');

console.log('Product add-ons: selection identity, cart persistence, quantity pricing and installment totals passed.');
