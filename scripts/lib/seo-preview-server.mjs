import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomInt } from 'node:crypto';
import { resolve } from 'node:path';

export async function startSeoPreview(handler, { directory = '.', port: requestedPort } = {}) {
  const backend = createServer(handler);
  backend.listen(0, '127.0.0.1');
  await once(backend, 'listening');
  let port = requestedPort;
  if (!port) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const reservation = createServer();
      const candidate = randomInt(20000, 50000);
      reservation.listen(candidate, '127.0.0.1');
      try {
        await once(reservation, 'listening');
        await new Promise(done => reservation.close(done));
        port = candidate;
        break;
      } catch (error) { if (error.code !== 'EADDRINUSE') throw error; }
    }
  }
  if (!port) throw new Error('Unable to allocate preview port');
  let logs = '';
  const child = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: resolve(directory), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BACKEND_URL: `http://127.0.0.1:${backend.address().port}`, MONITOR_URL: `http://127.0.0.1:${backend.address().port}`, MONITOR_AUTH_TOKEN: 'seo-preview-fixture', SITE_URL: 'https://onito.ir', SITE_INDEXABLE: 'true', NEXT_TELEMETRY_DISABLED: '1' },
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-10000); });
  const origin = `http://127.0.0.1:${port}`;
  const close = async () => {
    if (child.exitCode == null && child.signalCode == null) { const exited = once(child, 'exit'); child.kill(); await exited; }
    backend.closeAllConnections();
    await new Promise(done => backend.close(done));
  };
  for (let tries = 0; tries < 100; tries++) {
    if (child.exitCode != null) { await close(); throw new Error(logs); }
    try {
      await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(1000) });
      return { origin, close, logs: () => logs };
    } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  await close();
  throw new Error(`Preview did not start: ${logs}`);
}
