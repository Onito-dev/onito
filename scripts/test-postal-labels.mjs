/** Browser regression coverage for postal filtering, packing slips and bulk status updates.
 * PLAYWRIGHT_MODULE can point to an external Playwright installation.
 * Pass publisher-panel to exercise the publisher route's workspace.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.cwd();
const publisherView = process.argv[2] === 'publisher-panel';
const panel = publisherView ? 'publisher-panel' : 'admin-panel';
const panelSource = `apps/${panel}/src`;
const stylesheet = path.join(root, panelSource, 'app/globals.css');
const { css } = await require('postcss')([require('@tailwindcss/postcss')()]).process(readFileSync(stylesheet, 'utf8'), { from: stylesheet });
const fixture = `
  export const calls = window.calls = [];
  const base = {customerName:'مشتری',recipientName:'گیرنده آزمایشی',recipientPhone:'09123456789',province:'تهران',city:'تهران',fullAddress:'خیابان آزمایشی، کوچه بازی، پلاک ۱۲، واحد ۳',postalCode:'1234567890',quantity:1,lineTotalToman:100,paymentStatus:'paid',orderStatus:'processing',createdAt:'2026-11-10T00:00:00Z',addons:[]};
  export const initialOrders = [
    {...base,orderId:'one',orderNumber:'POST-ONE',customerNotes:'<script>unsafe()</script>',orderContents:[{titleFa:'بازی اول',quantity:2,addons:[]},{titleFa:'بازی دوم',quantity:1,addons:[{titleFa:'افزونه دوم',quantity:3}]}]},
    {...base,orderId:'two',orderNumber:'POST-TWO',city:'اصفهان',recipientName:'آزاده',orderContents:[{titleFa:'بازی اول',quantity:1,addons:[]}]},
    {...base,orderId:'three',orderNumber:'POST-THREE',city:null,postalCode:null},
    {...base,orderId:'dead',orderNumber:'POST-DEAD',orderStatus:'cancelled'},
  ];
  let fail = true;
  const api = {reports:{productSales:async ({productId})=>{window.reportProductId=productId; if(window.failReport){window.failReport=false;throw new Error('خطای دریافت سفارش‌ها');} return {rows:window.emptyReport?[]:[{productId,titleFa:'بازی اول',publisherName:'ناشر آزمایشی',customerOrders:initialOrders}]};}},orders:{update:async(id,body)=>{window.recipientCalls=(window.recipientCalls||[]).concat({id,body});if(window.failRecipient){window.failRecipient=false;throw new Error('خطای ذخیره گیرنده');}Object.assign(initialOrders.find(order=>order.orderId===id),body);return {};},updateStatus:async(id,body)=>{calls.push({id,body});if(id==='two' && fail){fail=false;throw new Error('خطای آزمایشی');}return {orderStatus:body.orderStatus};}}};
  const publisherView = ${publisherView};
  export const useAuth = ()=>({api,me:{
    user:{id: publisherView ? 'fixture-publisher' : 'fixture-admin'},
    roles:[publisherView ? 'publisher' : 'admin'],
    publisherId:publisherView ? 'test-publisher' : null,
    permissions:publisherView && !window.noReportPermission ? ['reports.read', ...(window.readOnly ? [] : ['orders.update'])] : [],
  }});
`;
const output = await build({
  stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import PostalLabelsWorkspace from './${panelSource}/components/PostalLabelsWorkspace';import{labelDocument,defaultLabelSettings,sortPostalOrders}from'./packages/panel-postal-labels/postal-labels';import{initialOrders}from'test:fixture';window.sortPostalOrders=sortPostalOrders;window.labelDocument=labelDocument;window.labelSettings=defaultLabelSettings;window.initialOrders=initialOrders;const root=createRoot(document.getElementById('root'));let revision=0;window.reloadWorkspace=(productId="fixture-product")=>root.render(<PostalLabelsWorkspace key={++revision} productId={productId}/>);window.reloadWorkspace();`, resolveDir: root, loader: 'tsx' },
  bundle:true,write:false,platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},
  plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/^(test:fixture|.*context\/AuthContext)$/},()=>({path:'fixture',namespace:'test'}));
    b.onLoad({filter:/^fixture$/,namespace:'test'},()=>({contents:fixture,loader:'js'}));
    b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'test'}));
    b.onLoad({filter:/^link$/,namespace:'test'},()=>({contents:'import React from "react";export default function Link(props){return <a {...props}/>}',loader:'jsx',resolveDir:root}));
    b.onResolve({filter:/^@\//},args=>{const base=path.join(root,panelSource,args.path.slice(2));return{path:[base+'.ts',base+'.tsx'].find(existsSync)};});
  }}],
});
const server=createServer((req,res)=>{
  if(req.url==='/app.css'){res.setHeader('Content-Type','text/css');res.end(css);return;}
  if(req.url==='/app.js'){res.setHeader('Content-Type','text/javascript');res.end(output.outputFiles[0].text);return;}
  if(req.url.startsWith('/brand/')){res.end(readFileSync(path.join(root,'apps',panel,'public',req.url)));return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="fa" dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try{
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})});
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByText('POST-ONE',{exact:false}).first().waitFor();
  assert.equal(await page.evaluate(()=>window.reportProductId),'fixture-product');
  assert.equal(await page.getByRole('heading',{level:1}).textContent(),'ساخت برچسب پستی · بازی اول');
  if(publisherView) assert.equal(await page.getByLabel('نام فرستنده',{exact:true}).inputValue(),'ناشر آزمایشی');
  assert.equal(await page.getByText('POST-DEAD',{exact:false}).count(),0);
  assert.equal(await page.getByText('شماره موبایل:',{exact:false}).count(),3);
  const listedOrders=()=>page.locator('a[href^="/orders/"]').evaluateAll(links=>links.map(link=>link.getAttribute('href').split('/').pop()));
  const city=page.getByRole('combobox',{name:'شهر گیرنده',exact:true});
  const sorting=page.getByRole('combobox',{name:'مرتب‌سازی',exact:true});
  await sorting.selectOption('city');
  assert.deepEqual(await listedOrders(),['two','one','three']);
  await sorting.selectOption('recipient');
  assert.equal((await listedOrders())[0],'two');
  await sorting.selectOption('without-addons');
  assert.deepEqual(await listedOrders(),['two','three','one']);
  await sorting.selectOption('addon-type');
  assert.deepEqual(await listedOrders(),['one','two','three']);
  await city.selectOption('city:اصفهان');
  assert.deepEqual(await listedOrders(),['two']);
  await page.getByLabel('انتخاب همه نتایج',{exact:false}).check();
  await page.getByRole('combobox',{name:/^افزونه/}).selectOption('with');
  assert.deepEqual(await listedOrders(),[]);
  assert.equal(await page.getByRole('button',{name:/چاپ یا ذخیره PDF/}).isDisabled(),true);
  await page.getByRole('combobox',{name:/^افزونه/}).selectOption('without');
  assert.deepEqual(await listedOrders(),['two']);
  await city.selectOption('missing');
  assert.deepEqual(await listedOrders(),['three']);
  await city.selectOption('all');
  await page.getByRole('combobox',{name:/^افزونه/}).selectOption('all');
  await page.getByRole('button',{name:'پاک کردن انتخاب‌ها'}).click();
  await sorting.selectOption('date');
  // Equal addon counts must still group matching sets, regardless of line/addon order.
  assert.deepEqual(await page.evaluate(()=>{
    const make=(id,names)=>({...window.initialOrders[0],orderId:id,orderContents:[{titleFa:'بازی',quantity:1,addons:names.map(titleFa=>({titleFa,quantity:1}))}]});
    const orders=[make('a',['ب','الف']),make('b',['ج','د']),make('c',['الف','ب']),make('d',[])];
    const sorted=window.sortPostalOrders(orders,'بازی','addon-type').map(o=>o.orderId);
    return {grouped:Math.abs(sorted.indexOf('a')-sorted.indexOf('c'))===1,last:sorted.at(-1),original:orders.map(o=>o.orderId)};
  }),{grouped:true,last:'d',original:['a','b','c','d']});
  await page.getByRole('combobox',{name:/^افزونه/}).selectOption('with');
  assert.equal(await page.getByText('POST-TWO',{exact:false}).count(),0);
  await page.getByLabel('انتخاب همه نتایج',{exact:false}).check();
  await page.getByRole('combobox',{name:/^افزونه/}).selectOption('without');
  assert.equal(await page.getByRole('button',{name:/چاپ یا ذخیره PDF/}).isDisabled(),true);
  await page.getByRole('combobox',{name:/^افزونه/}).selectOption('all');
  await page.getByRole('combobox',{name:/^اطلاعات گیرنده/}).selectOption('complete');
  await page.getByLabel('انتخاب همه نتایج',{exact:false}).check();
  await page.getByRole('button',{name:/ثبت وضعیت برای/}).click();
  await page.getByRole('alert').waitFor();
  assert.match(await page.getByRole('alert').textContent(),/POST-TWO.*خطای آزمایشی/);
  assert.equal(await page.evaluate(()=>window.calls.length),2);
  await page.getByRole('button',{name:/ثبت وضعیت برای/}).click();
  await page.waitForFunction(()=>window.calls.length===3);
  assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>c.id)),['one','two','two']);
  await page.getByRole('button',{name:'پیش‌نمایش اولین کارت'}).click();
  const frame=page.frameLocator('iframe');
  assert.equal(await frame.locator('.recipient .phone bdi').textContent(),'09123456789');
  await frame.getByText('بازی دوم / افزونه دوم × ۳',{exact:false}).waitFor();
  assert.equal(await frame.locator('.tearoff').count(),1);
  await page.getByRole('combobox',{name:/^نام بازی‌ها/}).selectOption('hidden');
  await page.getByRole('combobox',{name:/^نام افزونه‌ها/}).selectOption('hidden');
  await page.getByRole('combobox',{name:/^یادداشت مشتری/}).selectOption('inline');
  await frame.locator('.details').waitFor();
  assert.equal(await frame.locator('.tearoff').count(),0);
  assert.equal(await frame.locator('script').count(),0);
  assert.match(await frame.locator('.details').textContent(),/<script>unsafe\(\)<\/script>/);
  for(const width of [375,1280]){
    await page.setViewportSize({width,height:900});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`horizontal overflow at ${width}px`);
  }
  await page.getByLabel('نام فرستنده',{exact:true}).fill('فروشگاه اونیتو');
  await page.getByLabel('شماره تماس',{exact:true}).fill('02112345678');
  await page.getByLabel('نشانی کامل',{exact:true}).fill('تهران، خیابان فروشگاه');
  await page.getByLabel('کد پستی',{exact:true}).fill('1234567890');
  await page.getByRole('button',{name:'پاک کردن انتخاب‌ها'}).click();
  await page.getByRole('combobox',{name:/^اطلاعات گیرنده/}).selectOption('incomplete');
  await page.getByLabel('انتخاب همه نتایج',{exact:false}).check();
  await page.getByRole('button',{name:/چاپ یا ذخیره PDF/}).click();
  assert.match(await page.getByRole('alert').textContent(),/POST-THREE/);
  await page.getByRole('button',{name:'انصراف',exact:true}).click();
  await page.getByRole('combobox',{name:/^اطلاعات گیرنده/}).selectOption('complete');
  await page.getByLabel('انتخاب همه نتایج',{exact:false}).check();
  await page.evaluate(()=>{
    const open=window.open.bind(window);
    window.printCalls=0;
    window.open=(...args)=>{const win=open(...args);win.print=()=>{window.printCalls++};return win;};
  });
  await sorting.selectOption('city');
  const popupReady=page.waitForEvent('popup');
  await page.getByRole('button',{name:/چاپ یا ذخیره PDF/}).click();
  const popup=await popupReady;
  await page.waitForFunction(()=>window.printCalls===1);
  assert.equal(await popup.locator('article').count(),2);
  assert.deepEqual(await popup.locator('.order-number bdi').allTextContents(),['POST-TWO','POST-ONE']);
  assert.equal(await popup.locator('.brand-logo').first().evaluate(img=>img.complete && img.naturalWidth>0),true);
  assert.equal(await popup.evaluate(()=>document.fonts.check('400 12pt PostalVazirmatn','نشانی گیرنده')),true);
  assert.equal(await popup.evaluate(()=>[...document.fonts].filter(font=>font.family==='PostalVazirmatn' && font.status==='loaded').length),2);
  await popup.close();
  await page.getByRole('button',{name:'ذخیره مشخصات فرستنده'}).click();
  await page.getByRole('status').filter({hasText:'مشخصات فرستنده ذخیره شد'}).waitFor();
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('input[dir="ltr"]')?.value==='02112345678');
  assert.equal(await page.getByLabel('نام فرستنده',{exact:true}).inputValue(),'فروشگاه اونیتو');
  assert.equal(await page.getByLabel('شماره تماس',{exact:true}).inputValue(),'02112345678');
  assert.equal(await page.getByLabel('نشانی کامل',{exact:true}).inputValue(),'تهران، خیابان فروشگاه');
  assert.equal(await page.getByLabel('کد پستی',{exact:true}).inputValue(),'1234567890');
  const orderCheck = id => page.locator('div.flex.items-start').filter({has:page.locator(`a[href="/orders/${id}"]`)}).getByRole('checkbox');
  assert.equal(await orderCheck('one').isChecked(),true);
  assert.equal(await orderCheck('two').isChecked(),true);
  assert.equal(await orderCheck('three').isChecked(),true);
  await orderCheck('two').uncheck();
  await page.reload();
  await page.getByText('POST-ONE',{exact:false}).first().waitFor();
  assert.equal(await orderCheck('one').isChecked(),true);
  assert.equal(await orderCheck('two').isChecked(),false);
  await page.getByRole('button',{name:'پاک کردن انتخاب‌ها'}).click();
  await page.reload();
  await page.getByText('POST-ONE',{exact:false}).first().waitFor();
  assert.equal(await page.getByRole('button',{name:/چاپ یا ذخیره PDF/}).isDisabled(),true);
  // A different product must start with its own selection, even for the same orders.
  await orderCheck('one').check();
  await page.evaluate(()=>window.reloadWorkspace('other-product'));
  await page.waitForFunction(()=>window.reportProductId==='other-product');
  await page.getByText('POST-ONE',{exact:false}).first().waitFor();
  assert.equal(await orderCheck('one').isChecked(),false);
  await page.evaluate(()=>window.reloadWorkspace());
  await page.waitForFunction(()=>window.reportProductId==='fixture-product');
  await page.getByText('POST-ONE',{exact:false}).first().waitFor();
  assert.equal(await orderCheck('one').isChecked(),true);
  // Complete missing delivery details in place, retain drafts on failure, then print and reload.
  const editPage=await browser.newPage();
  await editPage.goto(`http://127.0.0.1:${server.address().port}`);
  await editPage.getByRole('button',{name:'ویرایش گیرنده POST-THREE',exact:true}).click();
  const editor=editPage.getByRole('form',{name:'ویرایش گیرنده POST-THREE',exact:true});
  assert.equal(await editor.getByLabel('نام گیرنده',{exact:true}).inputValue(),'گیرنده آزمایشی');
  assert.equal(await editor.getByLabel('شهر گیرنده',{exact:true}).evaluate(el=>el===document.activeElement),true);
  await editor.getByRole('button',{name:'ذخیره اطلاعات گیرنده',exact:true}).click();
  assert.equal(await editPage.evaluate(()=>window.recipientCalls?.length||0),0);
  await editor.getByLabel('شهر گیرنده',{exact:true}).fill('شیراز');
  await editor.getByLabel('استان گیرنده',{exact:true}).fill('فارس');
  await editor.getByLabel('کد پستی گیرنده',{exact:true}).fill(' 9876543210 ');
  await editor.getByLabel('نام گیرنده',{exact:true}).fill('گیرنده اصلاح‌شده');
  await editor.getByLabel('شماره تماس گیرنده',{exact:true}).fill('09121111111');
  await editor.getByLabel('نشانی کامل گیرنده',{exact:true}).fill('نشانی تکمیل‌شده');
  for(const width of [375,1280]){
    await editPage.setViewportSize({width,height:900});
    assert.equal(await editPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`editor overflow at ${width}px`);
  }
  await editPage.evaluate(()=>window.failRecipient=true);
  await editor.getByRole('button',{name:'ذخیره اطلاعات گیرنده',exact:true}).click();
  await editor.getByRole('alert').waitFor();
  assert.equal(await editor.getByLabel('شهر گیرنده',{exact:true}).inputValue(),'شیراز');
  await editor.getByRole('button',{name:'ذخیره اطلاعات گیرنده',exact:true}).click();
  await editor.waitFor({state:'detached'});
  assert.deepEqual(await editPage.evaluate(()=>window.recipientCalls.at(-1)),{id:'three',body:{recipientName:'گیرنده اصلاح‌شده',recipientPhone:'09121111111',province:'فارس',city:'شیراز',postalCode:'9876543210',fullAddress:'نشانی تکمیل‌شده'}});
  await editPage.getByRole('combobox',{name:/^اطلاعات گیرنده/}).selectOption('incomplete');
  assert.equal(await editPage.locator('a[href="/orders/three"]').count(),0);
  await editPage.getByRole('combobox',{name:/^اطلاعات گیرنده/}).selectOption('complete');
  await editPage.getByRole('combobox',{name:'شهر گیرنده',exact:true}).selectOption('city:شیراز');
  await editPage.getByLabel('انتخاب همه نتایج',{exact:false}).check();
  await editPage.getByRole('button',{name:'پیش‌نمایش اولین کارت'}).click();
  const editedFrame=editPage.frameLocator('iframe');
  await editedFrame.getByText('گیرنده اصلاح‌شده',{exact:true}).waitFor();
  assert.match(await editedFrame.locator('.recipient').textContent(),/9876543210/);
  await editPage.getByLabel('شماره تماس',{exact:true}).fill('02112345678');
  await editPage.getByLabel('نشانی کامل',{exact:true}).fill('تهران، خیابان فروشگاه');
  await editPage.getByLabel('کد پستی',{exact:true}).fill('1234567890');
  await editPage.evaluate(()=>{const open=window.open.bind(window);window.open=(...args)=>{const win=open(...args);win.print=()=>{};return win;};});
  const editedPopupReady=editPage.waitForEvent('popup');
  await editPage.getByRole('button',{name:/چاپ یا ذخیره PDF/}).click();
  const editedPopup=await editedPopupReady;
  await editedPopup.getByText('گیرنده اصلاح‌شده',{exact:true}).waitFor();
  assert.match(await editedPopup.locator('.recipient').textContent(),/شیراز.*نشانی تکمیل‌شده/);
  await editedPopup.close();
  // Fetching the report again reads the saved server fixture rather than an editor-only override.
  await editPage.evaluate(()=>window.reloadWorkspace());
  await editPage.getByRole('button',{name:'ویرایش گیرنده POST-THREE',exact:true}).click();
  assert.equal(await editPage.getByRole('form').getByLabel('شهر گیرنده',{exact:true}).inputValue(),'شیراز');
  await editPage.getByRole('button',{name:'انصراف',exact:true}).click();
  await editPage.close();
  // Validate physical card fit at all supported page densities and guard oversized text.
  const label=await browser.newPage();
  await label.goto(`http://127.0.0.1:${server.address().port}`);
  for(const perPage of [1,2,4,6,8]){
    const html=await page.evaluate(perPage=>window.labelDocument(Array.from({length:perPage+1},()=>window.initialOrders[perPage===8?1:0]),'بازی اول',{name:'فروشگاه اونیتو',phone:'02112345678',address:'تهران، خیابان فروشگاه، پلاک ۴۲',postalCode:'1234567890'},{...window.labelSettings,perPage},location.origin),perPage);
    await label.setContent(html);await label.evaluate(()=>document.fonts.ready);await label.emulateMedia({media:'print'});
    assert.equal(await label.locator('.page').count(),2);
    assert.equal(await label.locator('article').evaluateAll(cards=>cards.some(c=>c.scrollHeight>c.clientHeight+2||c.scrollWidth>c.clientWidth+2)),false,`overflow at ${perPage} cards`);
    assert.equal(await label.locator('article').first().evaluate(card=>{
      const footer=card.querySelector('footer');
      const previous=footer.previousElementSibling;
      return footer.getBoundingClientRect().top-previous.getBoundingClientRect().bottom<12;
    }),true,'unnecessary blank space above footer');
    if(perPage===4 && process.env.POSTAL_SCREENSHOT) await label.screenshot({path:process.env.POSTAL_SCREENSHOT,fullPage:true});
    if(perPage===4 && process.env.POSTAL_CARD_SCREENSHOT) await label.locator('article').first().screenshot({path:process.env.POSTAL_CARD_SCREENSHOT});
  }
  const oversized=await page.evaluate(()=>window.labelDocument([{...window.initialOrders[0],fullAddress:'نشانی بسیار طولانی '.repeat(1000)}],'بازی اول',{name:'اونیتو',phone:'021',address:'تهران',postalCode:'123'},{...window.labelSettings,perPage:8},location.origin));
  await label.setContent(oversized);await label.evaluate(()=>document.fonts.ready);
  assert.equal(await label.locator('article').evaluate(c=>c.scrollHeight>c.clientHeight+2),true);
  const retryPage=await browser.newPage();
  await retryPage.addInitScript(()=>{window.failReport=true;});
  await retryPage.goto(`http://127.0.0.1:${server.address().port}/products/fixture-product/postal-labels`);
  await retryPage.getByText('خطای دریافت سفارش‌ها',{exact:true}).waitFor();
  await retryPage.getByRole('button',{name:'تلاش دوباره'}).click();
  await retryPage.getByText('POST-ONE',{exact:false}).first().waitFor();
  await retryPage.close();
  if(publisherView){
    const readOnlyPage=await browser.newPage();
    await readOnlyPage.addInitScript(()=>{window.readOnly=true;});
    await readOnlyPage.goto(`http://127.0.0.1:${server.address().port}`);
    await readOnlyPage.getByText('POST-ONE',{exact:false}).first().waitFor();
    await readOnlyPage.getByLabel('انتخاب همه نتایج',{exact:false}).check();
    assert.equal(await readOnlyPage.getByRole('button',{name:/چاپ یا ذخیره PDF/}).isEnabled(),true);
    assert.equal(await readOnlyPage.getByRole('button',{name:/ویرایش گیرنده/}).count(),0);
    assert.equal(await readOnlyPage.getByRole('button',{name:/ثبت وضعیت برای/}).count(),0);
    await readOnlyPage.evaluate(()=>{window.noReportPermission=true;window.reloadWorkspace('foreign-product');});
    await readOnlyPage.getByText(/باید به گزارش فروش ناشر دسترسی داشته باشید/).waitFor();
    assert.equal(await readOnlyPage.evaluate(()=>window.reportProductId),'fixture-product');
    await readOnlyPage.close();
  }
  assert.deepEqual(errors,[]);
  console.log(`Postal labels for ${panel}: filters, scoped selection, partial failure/retry, preview, escaping and A4 layout passed.`);
}finally{await browser?.close();server.close();}
