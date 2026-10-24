/**
 * UI regression tests for receipt approval using the actual panel pages and a
 * mocked API. No database or running backend is needed.
 * Run: node scripts/test-receipt-review.mjs
 * Playwright must be available (or set PLAYWRIGHT_MODULE to its module path).
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = process.cwd();
const bundles = new Map();
const fixture = `
  const metrics = { lists: 0, approvals: [], failedOnce: false };
  function report() {
    document.getElementById("metrics").textContent = JSON.stringify(metrics);
  }
  const image = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="purple"/></svg>');
  const stages = [2, 3].map((n) => ({
    id: "inst-" + n, installmentNumber: n, amountToman: 100000,
    status: "under_review", dueLabelFa: "قسط " + n,
    orderItem: { id: "item-1", titleFa: "محصول آزمایشی", product: { titleFa: "محصول آزمایشی" } },
    payment: { id: "pay-" + n, receiptImageUrl: image, createdAt: "2026-10-24T00:00:00Z" }
  }));
  const order = {
    id: "order-1", orderNumber: "TEST-100", paymentStatus: "partially_paid",
    orderStatus: "processing", finalPayableToman: 300000,
    createdAt: "2026-10-24T00:00:00Z", customer: { user: { displayName: "خریدار آزمایشی" } },
    installments: stages, payments: [], _count: { items: 1 }
  };
  async function list() {
    metrics.lists++; report();
    return { data: [structuredClone(order)], total: 1, totalPages: 1 };
  }
  const api = {
    orders: { list, pendingReceipts: list, reviewedReceipts: list,
      get: async () => structuredClone(order) },
    installments: { verify: async (id, body) => {
      metrics.approvals.push({ id, action: body.action }); report();
      await new Promise((resolve) => setTimeout(resolve, 40));
      if (id === "inst-3" && !metrics.failedOnce) {
        metrics.failedOnce = true; report(); throw new Error("خطای آزمایشی شبکه");
      }
      const stage = stages.find((s) => s.id === id);
      stage.status = body.action === "approve" ? "paid" : "rejected";
      order.paymentStatus = stages.every((s) => s.status === "paid") ? "paid" : "partially_paid";
      return { ...stage, paidAt: "2026-10-24T00:00:00Z" };
    } }
  };
  export const useAuth = () => ({ api, me: { roles: ["admin"], permissions: ["payments.verify"] } });
`;

for (const panel of ["admin-panel", "publisher-panel"]) {
  for (const route of ["orders", "receipts"]) {
    const key = panel + "/" + route;
    const entry = path.join(root, "apps", panel, "src/app/(panel)", route, "page.tsx");
    const output = await build({
      stdin: {
        contents: `import React from "react"; import { createRoot } from "react-dom/client"; import Page from ${JSON.stringify(entry)};
          createRoot(document.getElementById("root")).render(<Page />);`,
        resolveDir: root, loader: "tsx",
      },
      bundle: true, write: false, platform: "browser", jsx: "automatic",
      define: { "process.env.NODE_ENV": '"development"' },
      plugins: [{
        name: "panel-test-api",
        setup(b) {
          b.onResolve({ filter: /^@\/context\/AuthContext$/ }, () => ({ path: "auth", namespace: "test" }));
          b.onLoad({ filter: /^auth$/, namespace: "test" }, () => ({ contents: fixture, loader: "js" }));
          b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "test" }));
          b.onLoad({ filter: /^link$/, namespace: "test" }, () => ({
            contents: 'import React from "react"; export default function Link({children,...props}) { return <a {...props}>{children}</a> }; export const useLinkStatus = () => ({ pending: false });',
            loader: "jsx", resolveDir: root,
          }));
          b.onResolve({ filter: /^@\// }, (args) => {
            const base = path.join(root, "apps", panel, "src", args.path.slice(2));
            return { path: [base + ".tsx", base + ".ts", base + "/index.tsx"].find(existsSync) };
          });
        },
      }],
    });
    bundles.set(key, output.outputFiles[0].text);
  }
}

const server = createServer((req, res) => {
  const key = req.url.slice(1).replace(/\.js$/, "");
  if (req.url.endsWith(".js")) {
    res.setHeader("Content-Type", "text/javascript");
    res.end(bundles.get(key));
  } else {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(`<!doctype html><html lang="fa" dir="rtl"><body><div id="root"></div><pre id="metrics"></pre><script src="/${key}.js"></script></body></html>`);
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
});
let checks = 0;
try {
  for (const key of bundles.keys()) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/${key}`);
    const approve = () => page.getByRole("button", { name: "تأیید رسید قسط", exact: true });
    await approve().first().waitFor();
    assert.equal(await approve().count(), 2, key + ": later installments are visible");
    checks++;
    await approve().first().click();
    await page.getByText("رسید قسط تأیید شد", { exact: false }).first().waitFor();
    assert.equal(await approve().count(), 1, key + ": reviewed receipt cannot be approved again");
    checks++;
    await approve().click();
    await page.getByText("خطای آزمایشی شبکه", { exact: true }).waitFor();
    assert.equal(await approve().count(), 1, key + ": network failure keeps remaining receipt available");
    checks++;
    await approve().click();
    await page.waitForFunction(() =>
      document.querySelectorAll('button').length > 0 &&
      ![...document.querySelectorAll('button')].some((b) => b.textContent.trim() === "تأیید رسید قسط")
    );
    // The former implementation refetched the queue after a 600 ms timer.
    await page.waitForTimeout(800);
    const metrics = JSON.parse(await page.locator("#metrics").textContent());
    assert.equal(metrics.lists, 1, key + ": approving receipts does not reload the list");
    assert.deepEqual(metrics.approvals.map((x) => x.id), ["inst-2", "inst-3", "inst-3"]);
    assert.deepEqual(errors, [], key + ": no client exceptions");
    checks += 3;
    console.log("PASS", key);
    await page.close();
  }
  console.log(`${checks} receipt review checks passed.`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

