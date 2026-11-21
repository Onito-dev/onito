const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
const { validateConnectedCart } = require('../src/lib/connected-cart.ts');
const { buildCartLines, summarizeCart, cartCashback } = require('../src/lib/pricing.ts');
const game = { id: 'product-1', priceToman: 100000, inStock: true, editions: [{ id:'edition-1', inStock:true, priceModifierToman:0 }] };
const item = { id:'line-1', gameId:game.id, quantity:1, unitPriceToman:100000, isKickstarter:false, editionId:'edition-1' };
const validate = (patch={}, product=game, plans=[]) => validateConnectedCart([{...item,...patch}], [product], [], plans).ok;
assert.equal(validate(), true);
assert.equal(validate({quantity:0}), false);
assert.equal(validate({quantity:1.5}), false);
assert.equal(validate({unitPriceToman:90000}), false);
assert.equal(validate({}, {...game,inStock:false}), false);
assert.equal(validate({}, {...game,isComingSoon:true}), false);
assert.equal(validate({}, {...game,editions:[{...game.editions[0],priceModifierToman:5000}]}), false);
const selectedPlan = {id:'plan-1',installmentCount:3};
assert.equal(validate({installmentPlan:selectedPlan, selectedInstallmentPlanId:'plan-1'},game,[{id:'plan-2',installmentCount:3}]),false,'do not silently replace a retired plan with another of the same duration');
assert.equal(validate({installmentPlan:selectedPlan}, {...game,paymentPlanIds:['plan-2']}, [selectedPlan]),false);
assert.equal(validate({installmentPlan:selectedPlan}, {...game,paymentPlanIds:['plan-1']}, [selectedPlan]),true);
assert.equal(validateConnectedCart([{...item,isKickstarter:true,campaignId:'campaign-1',tierId:'tier-1',editionId:undefined,unitPriceToman:80000}],[],[{id:'campaign-1',productId:game.id,status:'active',game,tiers:[{id:'tier-1',priceToman:80000}]}],[]).ok,true);

const upcomingGame = { ...game, isComingSoon: true, productType: 'coming_soon' };
const preorder = { ...item, isKickstarter: true, campaignId: 'campaign-1', editionId: undefined, unitPriceToman: game.priceToman };
const campaign = { id: preorder.campaignId, productId: game.id, status: 'active', game: upcomingGame };
assert.equal(validateConnectedCart([preorder], [], [campaign], []).ok, true);
assert.equal(validateConnectedCart([preorder], [], [{ ...campaign, status: 'funded' }], []).ok, false);
assert.equal(validateConnectedCart([preorder], [], [{ ...campaign, game: { ...upcomingGame, productType: 'out_of_stock' } }], []).ok, false);
const mixed = buildCartLines([
  {...item,quantity:2,selectedAddons:[{addonId:'addon',priceToman:20000}],cashbackPercent:10},
  {...item,id:'line-2',unitPriceToman:90000,quantity:2,cashbackPercent:5,installmentPlan:{id:'plan-3',installmentCount:3,interestRatePercent:10}},
], line => line.installmentPlan || null);
const totals = summarizeCart(mixed,30000,15000);
assert.equal(totals.itemsTotalToman,400000,'add-on is charged once per line');
assert.equal(totals.payableTodayToman,283000,'coupon reduces the advance without double-subtracting external payment');
assert.equal(totals.commitmentToman + 15000,439000);
assert.equal(totals.advanceToman,48000);
assert.equal(cartCashback(mixed,30000).totalToman,28675,'cashback excludes shipping and financing');
console.log('Connected cart assertions passed (eligibility, stale prices, plans, variants, mixed pricing, coupon, cashback).');

assert.equal(validate({unitPriceToman:105000}, {...game,editions:[{...game.editions[0],priceModifierToman:5000}]}),true,'priced edition matches the catalog');
