/** Real profile page, login form and auth provider; all account APIs are local fixtures.
 * Run from the Onito root. Set PLAYWRIGHT_MODULE if Playwright is installed elsewhere.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = process.env.ONITO_ROOT || process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const { build } = require('esbuild');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const source = await build({
  stdin: {
    contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
      import ProfilePage from './app/profile/page';
      import {AuthProvider} from './src/context/AuthContext';
      createRoot(document.getElementById('root')).render(<AuthProvider><ProfilePage/></AuthProvider>);`,
    resolveDir: root, loader: 'tsx',
  },
  bundle: true, write: false, platform: 'browser', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [{ name: 'profile-fixtures', setup(builder) {
    // Keep the real profile page and auth code; omit unrelated catalog/dashboard UI.
    builder.onResolve({ filter: /^\.\.\/\.\.\/src\/App$/ }, () => ({ path: 'app', namespace: 'fixture' }));
    builder.onLoad({ filter: /^app$/, namespace: 'fixture' }, () => ({
      resolveDir: root, loader: 'tsx', contents: `
        import {useAuth} from './src/context/AuthContext';
        import {AuthForm} from './src/components/AuthForm';
        export default function App() {
          const auth=useAuth();
          return auth.loading ? <p>Restoring session</p> : auth.isAuthenticated
            ? <p data-testid="signed-in">Signed in</p> : <AuthForm onSuccess={()=>{}}/>;
        }`,
    }));
    builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: 'navigation', namespace: 'fixture' }));
    builder.onLoad({ filter: /^navigation$/, namespace: 'fixture' }, () => ({
      contents: 'export const useSearchParams=()=>new URLSearchParams(window.location.search);',
    }));
  } }],
});
const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  res.setHeader('Content-Type', pathname === '/test.js' ? 'text/javascript' : 'text/html; charset=utf-8');
  res.end(pathname === '/test.js' ? source.outputFiles[0].text : pathname.startsWith('/tools')
    ? '<!doctype html><title>Tools destination</title><p>Tools</p>'
    : '<!doctype html><div id="root"></div><script src="/test.js"></script>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
const tokens = { accessToken: 'fixture-access', refreshToken: 'fixture-refresh', expiresIn: 900 };
const profile = { user: { id: 'fixture-user', phone: '09123456789', displayName: 'Fixture customer' }, roles: ['customer'] };
async function scenario({ saved = false, register = false, reject = false, delay = 0 } = {}) {
  const context = await browser.newContext();
  if (saved) await context.addInitScript(value => localStorage.setItem('onito_auth_tokens', JSON.stringify(value)), tokens);
  const page = await context.newPage();
  const errors = []; const calls = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const request = route.request(); const pathname = new URL(request.url()).pathname;
    calls.push({ pathname, body: request.postDataJSON(), authorization: request.headers().authorization });
    if (pathname === '/api/auth/me' && delay) await new Promise(resolve => setTimeout(resolve, delay));
    const unauthorized = reject && ['/api/auth/me', '/api/auth/refresh'].includes(pathname);
    const body = unauthorized ? { success: false } : pathname === '/api/auth/request-otp'
      ? { success: true, needsRegister: register }
      : { success: true, data: pathname === '/api/auth/me' ? profile
        : ['/api/auth/login', '/api/auth/register'].includes(pathname) ? tokens : [] };
    await route.fulfill({ status: unauthorized ? 401 : 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, page, errors, calls };
}
async function visit(test, destination) {
  await test.page.goto(`${origin}/profile${destination === undefined ? '' : `?returnTo=${encodeURIComponent(destination)}`}`);
}
async function close(test) { assert.deepEqual(test.errors, []); await test.context.close(); }
try {
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  let test = await scenario({ saved: true, delay: 250 });
  const nested = '/tools/music?game=catan#library';
  await visit(test, nested);
  assert.equal(new URL(test.page.url()).pathname, '/profile', 'Do not return before the saved session is validated');
  await test.page.waitForURL(origin + nested, { timeout: 4000 });
  assert.ok(test.calls.some(call => call.pathname === '/api/auth/me' && call.authorization === 'Bearer fixture-access'));
  await close(test);
  console.log('PASS: restored session returns to the exact Tools path, query and fragment');

  for (const register of [false, true]) {
    test = await scenario({ register });
    await visit(test, '/tools/table/join?code=ABC123');
    await test.page.locator('input[type="tel"]').fill('09123456789');
    await test.page.getByRole('button', { name: 'دریافت کد تایید' }).click();
    await test.page.locator('input[maxlength="5"]').fill('12345');
    await test.page.getByRole('button', { name: register ? 'ثبت‌نام و ورود' : 'ورود به حساب', exact: true }).click();
    await test.page.waitForURL(origin + '/tools/table/join?code=ABC123');
    assert.ok(test.calls.some(call => call.pathname === (register ? '/api/auth/register' : '/api/auth/login') && call.body.otp === '12345'));
    assert.equal(await test.page.evaluate(() => JSON.parse(localStorage.getItem('onito_auth_tokens')).accessToken), tokens.accessToken);
    await close(test);
    console.log(`PASS: new OTP ${register ? 'registration' : 'login'} persists the session and returns to Tools`);
  }

  for (const destination of [undefined, 'https://example.invalid/tools', '//example.invalid/tools', '/profile', '/tools-other', '/tools/../profile']) {
    test = await scenario({ saved: true }); await visit(test, destination);
    await test.page.getByTestId('signed-in').waitFor();
    await test.page.waitForTimeout(150);
    assert.equal(new URL(test.page.url()).pathname, '/profile', String(destination));
    await close(test);
  }
  console.log('PASS: normal profile visits and invalid/external return destinations stay on the profile');

  test = await scenario(); await visit(test, '/tools');
  await test.page.locator('input[type="tel"]').waitFor();
  assert.equal(new URL(test.page.url()).pathname, '/profile'); await close(test);
  test = await scenario({ saved: true, reject: true }); await visit(test, '/tools');
  await test.page.locator('input[type="tel"]').waitFor();
  assert.equal(new URL(test.page.url()).pathname, '/profile'); await close(test);
  console.log('PASS: guests and rejected sessions must sign in before returning');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
