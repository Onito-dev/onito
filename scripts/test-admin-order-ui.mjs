/** Actual React pages with a mocked API; no running app or database required.
 * Set PLAYWRIGHT_MODULE when Playwright is installed outside this workspace.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.cwd();
const fixture = `
  export const metrics = window.metrics = { customers: [], orders: [], products: [], navigation: [], failed: false };
  export const user = { id: 'user', displayName: 'کاربر آزمایشی', phone: '09123456789', addresses: [] };
  const address = { id: 'address', recipientName: 'گیرنده', phone: user.phone, province: 'تهران', city: 'تهران', fullAddress: 'نشانی ذخیره‌شده', postalCode: '1234567890', isDefault: true };
  const customer = { customerId: 'customer', userId: user.id, displayName: 'مشتری موجود', phone: user.phone, addresses: [address] };
  const base = { titleFa: 'محصول ناشر اول', priceToman: 100, status: 'active', productType: 'ready', installmentSupported: true, paymentPlanIds: ['plan'] };
  export const active = {
    id: 'active', orderNumber: 'ACTIVE-ORDER', orderStatus: 'processing', paymentStatus: 'pending', paymentMethod: 'installments', status: 'pending_receipt',
    finalPayableToman: 100, totalItemsPriceToman: 100, discountAmountToman: 0, shippingFeeToman: 0,
    createdAt: '2026-10-29T00:00:00Z', createdAtFa: 'امروز', userId: user.id,
    user: { name: user.displayName, phone: user.phone, address },
    items: [{ id: 'line', titleFa: 'بازی آزمایشی', gameTitleFa: 'بازی آزمایشی', vendorId: 'vendor', vendorName: 'ناشر', quantity: 1, unitPriceToman: 100 }],
    installmentSchedule: [{ id: 'installment', cartItemId: 'line', installmentNumber: 1, amountToman: 100, title: 'قسط اول', dueDateFa: 'امروز', status: 'pending' }],
  };
  export const orders = [{ ...active, id: 'cancelled', orderNumber: 'CANCELLED-ORDER', orderStatus: 'cancelled', finalPayableToman: 999999 }, active];
  window.testActive = active;
  export const vendors = [{ id: 'vendor', nameFa: 'ناشر', bankCardInfo: {} }];
  export const api = {
    products: { list: async ({page}) => { metrics.products.push(page); return { data: page === 1 ? [{ ...base, id: 'p1' }, { ...base, id: 'hidden', titleFa: 'محصول ناموجود', productType: 'out_of_stock' }] : [{ ...base, id: 'p2', titleFa: 'محصول ناشر دوم' }], totalPages: 2 }; } },
    paymentPlans: { list: async () => [{ id: 'plan', nameFa: 'سه قسط', installmentCount: 3, isActive: true }] },
    shipping: { methods: { public: async () => [{ id: 'shipping', nameFa: 'ارسال رایگان', baseCostToman: 0 }] } },
    customers: { list: async () => ({ data: [], total: 0, totalPages: 1 }) },
    orders: {
      list: async () => ({ data: [], total: 0, totalPages: 1 }),
      searchCustomers: async () => ({ data: [customer] }),
      createCustomer: async body => { metrics.customers.push(body); return { ...customer, addresses: [] }; },
      createOnBehalf: async body => {
        metrics.orders.push(body);
        if (!metrics.failed) { metrics.failed = true; throw new Error('خطای آزمایشی ثبت سفارش'); }
        return { id: 'created-order' };
      },
    },
  };
  const refreshSession = async () => false;
  const auth = { api, me: { roles: ['admin'], permissions: [] }, tokens: { accessToken: 'test-token' }, user, refreshSession, refreshAddresses: async () => [] };
  export const useAuth = () => auth;
  export const readStoredAccessToken = () => 'test-token';
`;
const pages = {
  'admin-order': ['apps/admin-panel/src/app/(panel)/orders/new/page.tsx', 'default', '<Page />'],
  'admin-order-new-customer': ['apps/admin-panel/src/app/(panel)/orders/new/page.tsx', 'default', '<Page />'],
  'admin-order-unavailable': ['apps/admin-panel/src/app/(panel)/orders/new/page.tsx', 'default', '<Page />'],
  'admin-customer': ['apps/admin-panel/src/app/(panel)/customers/new/page.tsx', 'default', '<Page />'],
  'orders-link': ['apps/admin-panel/src/app/(panel)/orders/page.tsx', 'default', '<Page />'],
  'customers-link': ['apps/admin-panel/src/app/(panel)/customers/page.tsx', 'default', '<Page />'],
  tracker: ['src/components/OrdersTrackerView.tsx', 'OrdersTrackerView', '<Page orders={orders} currentUser={user} vendors={vendors} onUploadReceiptForOrder={async () => ({ok:true})} onViewOrderDetails={() => {}} />'],
  profile: ['src/components/UserProfileDashboard.tsx', 'UserProfileDashboard', '<Page user={user} orders={orders} vendors={vendors} initialTab="orders" onUpdateUser={() => {}} onViewOrderDetails={() => {}} />'],
  detail: ['src/components/OrderDetailView.tsx', 'OrderDetailView', '<Page orderId="cancelled" orders={[{...active,id:"cancelled"}]} vendors={vendors} isAuthenticated={true} onSubmitReceipt={async () => ({ok:true})} onBack={() => {}} />'],
  'detail-active': ['src/components/OrderDetailView.tsx', 'OrderDetailView', '<Page orderId="active" orders={[active]} vendors={vendors} isAuthenticated={true} onSubmitReceipt={async () => ({ok:true})} onBack={() => {}} />'],
};
const bundles = new Map();
for (const [key, [file, exported, element]] of Object.entries(pages)) {
  const entry = path.join(root, file);
  const output = await build({
    stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
      import ${exported === 'default' ? 'Page' : `{${exported} as Page}`} from ${JSON.stringify(entry)};
      import {orders,active,user,vendors} from 'test:fixture';
      createRoot(document.getElementById('root')).render(${element});`, resolveDir: root, loader: 'tsx' },
    bundle: true, write: false, platform: 'browser', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [{ name: 'test-fixtures', setup(b) {
      b.onResolve({ filter: /^(test:fixture|.*context\/AuthContext)$/ }, () => ({ path: 'fixture', namespace: 'test' }));
      b.onLoad({ filter: /^fixture$/, namespace: 'test' }, () => ({ contents: fixture, loader: 'js' }));
      b.onResolve({ filter: /context\/ThemeContext$/ }, () => ({ path: 'theme', namespace: 'test' }));
      b.onLoad({ filter: /^theme$/, namespace: 'test' }, () => ({ contents: 'export const useTheme=()=>({mode:"light",setMode:()=>{}});' }));
      b.onResolve({ filter: /lib\/wallet$/ }, () => ({ path: 'wallet', namespace: 'test' }));
      b.onLoad({ filter: /^wallet$/, namespace: 'test' }, () => ({ contents: 'export const useWallet=()=>({wallet:{balanceToman:0,blockedToman:0,cashbackToman:0,transactions:[]},loading:false,refresh:()=>{}});' }));
      b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: 'navigation', namespace: 'test' }));
      b.onLoad({ filter: /^navigation$/, namespace: 'test' }, () => ({ contents: 'const router={push:path=>window.metrics.navigation.push(path)};export const useRouter=()=>router;' }));
      b.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'test' }));
      b.onLoad({ filter: /^link$/, namespace: 'test' }, () => ({ contents: 'import React from "react";export default function Link({children,...props}){return <a {...props}>{children}</a>};', loader: 'jsx', resolveDir: root }));
      b.onResolve({ filter: /^@\// }, args => {
        const base = path.join(root, 'apps/admin-panel/src', args.path.slice(2));
        return { path: [base + '.tsx', base + '.ts'].find(existsSync) };
      });
    } }],
  });
  bundles.set(key, output.outputFiles[0].text);
}
const server = createServer((req, res) => {
  const key = req.url.slice(1).replace(/\.js$/, '');
  res.setHeader('Content-Type', req.url.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8');
  res.end(req.url.endsWith('.js') ? bundles.get(key) : `<!doctype html><html lang="fa" dir="rtl"><body><div id="root"></div><script src="/${key}.js"></script></body></html>`);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
try {
  for (const key of bundles.keys()) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(key, error.message); });
    let detailAuth;
    if (key.startsWith('detail')) await page.route('**/api/orders/**', async route => {
      detailAuth = route.request().headers().authorization;
      const body = key === 'detail' ? {success:false,message:'این سفارش لغو شده است.'} : {success:true,data:await page.evaluate(() => window.testActive)};
      return route.fulfill({ status: key === 'detail' ? 404 : 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/${key}`);
    if (key === 'admin-customer') {
      await page.getByLabel('شماره موبایل', { exact: true }).fill('09123456789');
      await page.getByLabel('نام و نام خانوادگی', { exact: true }).fill('مشتری تازه');
      await page.getByRole('button', { name: 'ثبت مشتری', exact: true }).click();
      await page.waitForFunction(() => window.metrics.navigation.length === 1);
      assert.equal((await page.evaluate(() => window.metrics.customers))[0].fullName, 'مشتری تازه');
      assert.deepEqual(await page.evaluate(() => window.metrics.navigation), ['/customers/customer']);
    } else if (key.startsWith('admin-order')) {
      const newCustomer = key.endsWith('new-customer');
      // A manual order may include an «ناموجود» (out_of_stock) product; the
      // picker keeps it and its line sets `allowUnavailable` on the request.
      const unavailable = key.endsWith('-unavailable');
      const lineTitle = unavailable ? 'محصول ناموجود' : 'محصول ناشر دوم';
      if (newCustomer) {
        await page.getByRole('button', { name: 'افزودن مشتری جدید', exact: true }).click();
        await page.getByLabel('شماره موبایل *', { exact: true }).fill('09123456789');
        await page.getByLabel('نام و نام خانوادگی', { exact: true }).fill('مشتری تازه');
        await page.getByRole('button', { name: 'ثبت مشتری', exact: true }).click();
        await page.getByRole('button', { name: 'تغییر مشتری', exact: true }).waitFor();
        for (const [label,value] of [['نام گیرنده *','گیرنده جدید'],['تلفن گیرنده *','09123456789'],['استان *','تهران'],['شهر *','تهران'],['کدپستی *','1234567890'],['نشانی کامل *','نشانی آزمایشی']]) {
          await page.getByLabel(label, { exact: true }).fill(value);
        }
        await page.getByRole('button', { name: /ثبت به‌عنوان پرداخت‌شده/ }).click();
      } else {
        await page.getByPlaceholder('جستجوی مشتری با نام یا شماره موبایل…').fill('مشتری');
        await page.getByRole('button', { name: /مشتری موجود/ }).click();
      }
      await page.getByLabel('انتخاب محصول', { exact: true }).selectOption(unavailable ? 'hidden' : 'p2');
      assert.equal(await page.getByRole('option', { name: /محصول ناموجود/ }).count(), 1);
      await page.getByRole('button', { name: 'افزودن', exact: true }).click();
      if (!newCustomer && !unavailable) await page.getByLabel(`طرح اقساطی ${lineTitle}`).selectOption('plan');
      await page.getByLabel('روش ارسال', { exact: true }).selectOption('shipping');
      await page.getByRole('button', { name: 'ثبت سفارش', exact: true }).click();
      await page.getByText('خطای آزمایشی ثبت سفارش', { exact: true }).waitFor();
      assert.equal(await page.getByLabel(`طرح اقساطی ${lineTitle}`).inputValue(), newCustomer || unavailable ? '' : 'plan');
      await page.getByRole('button', { name: 'ثبت سفارش', exact: true }).click();
      await page.waitForFunction(() => window.metrics.navigation.length === 1);
      const metrics = await page.evaluate(() => window.metrics);
      assert.deepEqual(metrics.products, [1,2]);
      assert.equal(metrics.orders[1].customerId, 'customer');
      assert.equal(metrics.orders[1].addressId, newCustomer ? undefined : 'address');
      assert.equal(metrics.orders[1].items[0].productId, unavailable ? 'hidden' : 'p2');
      assert.equal(metrics.orders[1].items[0].installmentPlanId, newCustomer || unavailable ? undefined : 'plan');
      assert.equal(metrics.orders[1].markAsPaid, newCustomer ? true : undefined);
      assert.equal(metrics.orders[1].allowUnavailable, unavailable ? true : undefined);
      if (newCustomer) {
        assert.equal(metrics.customers[0].fullName, 'مشتری تازه');
        assert.equal(metrics.orders[1].fullAddress, 'نشانی آزمایشی');
      }
      assert.deepEqual(metrics.navigation, ['/orders/created-order']);
    } else if (key.endsWith('-link')) {
      const href = key === 'orders-link' ? '/orders/new' : '/customers/new';
      await page.locator(`a[href="${href}"]`).waitFor();
    } else if (key === 'detail') {
      await page.getByText('این سفارش لغو شده است.', { exact: true }).waitFor();
      assert.equal(detailAuth, 'Bearer test-token', 'cached detail must revalidate with authentication');
      assert.equal(await page.getByRole('button', { name: /ارسال رسید/ }).count(), 0);
      assert.equal(await page.getByText('ACTIVE-ORDER', { exact: true }).count(), 0);
    } else if (key === 'detail-active') {
      await page.getByRole('button', { name: 'ارسال رسید این قسط', exact: true }).waitFor();
      assert.equal(detailAuth, 'Bearer test-token');
    } else {
      if (key === 'tracker') await page.locator('#tab-user-all-orders').click();
      await page.getByText(/ACTIVE-ORDER/).first().waitFor();
      assert.equal(await page.getByText(/CANCELLED-ORDER/).count(), 0, 'cancelled orders cannot be expanded or opened');
      if (key === 'profile') {
        assert.equal(await page.locator('#pay-installments-btn-active').count(), 1);
        assert.equal(await page.locator('#pay-installments-btn-cancelled').count(), 0);
      }
    }
    assert.deepEqual(errors, [], key + ': no browser errors');
    console.log('PASS', key);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}
