// Exercise production workspace packages with plain Node, without TS loaders,
// a running database or any production credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { compileWorkspaceRuntime } = require('../docker/compile-workspace-runtime.cjs');

const repository = path.resolve(__dirname, '..');
const dependencies = process.env.ONITO_RUNTIME_NODE_MODULES || path.join(repository, 'node_modules');
const backend = path.join(repository, 'apps/backend/dist');
assert.ok(fs.existsSync(path.join(backend, 'app.module.js')), 'Run npm run build:backend first');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'onito-backend-runtime-'));
try {
  compileWorkspaceRuntime(path.join(temporary, 'packages'));
  fs.cpSync(backend, path.join(temporary, 'apps/backend/dist'), { recursive: true });
  fs.mkdirSync(path.join(temporary, 'node_modules/@onito'), { recursive: true });
  for (const name of ['shared-types', 'logger']) {
    fs.symlinkSync(path.join(temporary, 'packages', name),
      path.join(temporary, 'node_modules/@onito', name), process.platform === 'win32' ? 'junction' : 'dir');
  }
  execFileSync(process.execPath, ['--no-experimental-strip-types', '-e', `
    const assert = require('node:assert/strict');
    const { createRequire } = require('node:module');
    const requireRuntime = createRequire(process.cwd() + '/consumer.cjs');
    const shared = requireRuntime('@onito/shared-types');
    assert.ok(shared.OTP_PATTERN.test('12345'));
    const shipping = requireRuntime('@onito/shared-types/shipping');
    assert.equal(shipping.normalizeTrackingNumber('۱۲۳۴۵'), '12345');
    assert.ok(requireRuntime('@onito/shared-types/seo'));
    requireRuntime('@onito/logger').createLogger({ app: 'backend', enableConsole: false }).info('runtime ready');
    const { AppModule } = requireRuntime('./apps/backend/dist/app.module.js');
    const { NestFactory } = requireRuntime('@nestjs/core');
    const { FastifyAdapter } = requireRuntime('@nestjs/platform-fastify');
    // Resolve the full provider graph without running database or gateway init hooks.
    NestFactory.create(AppModule, new FastifyAdapter(), { logger: false, abortOnError: false })
      .then(async (app) => {
        await app.close();
        console.log('PASS: backend dependencies resolve in plain Node.js without TypeScript support.');
      })
      .catch((error) => {
        console.error(error);
        process.exitCode = 1;
      });
  `], {
    cwd: temporary,
    env: { ...process.env, NODE_ENV: 'test', NODE_PATH: dependencies },
    stdio: 'inherit',
    windowsHide: true,
  });
} finally {
  // Only remove this test's unique temporary directory.
  assert.equal(path.dirname(path.resolve(temporary)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith('onito-backend-runtime-'));
  fs.rmSync(temporary, { recursive: true, force: true });
}
