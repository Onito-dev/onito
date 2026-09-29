/**
 * End-to-end smoke test for product image uploads.
 *
 * The rules this suite locks in:
 *  1. uploading requires a session AND `products.update` (401 / 403 otherwise)
 *  2. the FORMAT comes from the bytes, not from `Content-Type` — a text payload
 *     labelled `image/png` is rejected (this is what stops an .html being
 *     stored under an image name and served from our own origin)
 *  3. PNG and JPEG magic bytes are accepted and stored under a generated name
 *  4. the returned URL serves the SAME bytes publicly (no auth on <img> loads)
 *     with an immutable cache header
 *  5. anything over 5 MB is refused
 *  6. the file route refuses traversal and unknown names (404)
 *
 * Requires the backend on :4000. Every file it creates is deleted at the end.
 *
 *   node scripts/test-uploads.mjs
 */
import { unlink } from "node:fs/promises";
import { resolve } from "node:path";

const BASE = "http://localhost:4000/api";
const ADMIN_PHONE = "09120000000";
const CUSTOMER_PHONE = "09121111111";

/** 1×1 transparent PNG / 1×1 JPEG — real files, so real magic bytes. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64"
);
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==",
  "base64"
);

async function req(path, { method = "GET", token, body, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  if (body && !Buffer.isBuffer(body)) finalHeaders["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers: finalHeaders,
    body: Buffer.isBuffer(body) ? body : body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null), res };
}

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "✅" : "❌"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

/** Where the backend actually wrote the files (it runs with cwd apps/backend). */
const UPLOAD_DIR = resolve(
  process.env.UPLOAD_DIR || "apps/backend/uploads"
);
const cleanup = [];

try {
  const login = async (phone, password) =>
    (
      await req("/v1/auth/login", { method: "POST", body: { phone, password } })
    ).json?.data?.accessToken;

  const adminToken = await login(ADMIN_PHONE, "Onito-Admin-1234");
  const customerToken = await login(CUSTOMER_PHONE, "Demo-1234");
  check("admin session acquired", Boolean(adminToken));

  // 1. Auth + permission
  const anon = await req("/v1/uploads/images", {
    method: "POST",
    body: PNG,
    headers: { "Content-Type": "image/png" },
  });
  check("upload without a session is rejected", anon.status === 401, `status=${anon.status}`);

  const forbidden = await req("/v1/uploads/images", {
    method: "POST",
    token: customerToken,
    body: PNG,
    headers: { "Content-Type": "image/png" },
  });
  check(
    "upload without products.update is forbidden",
    forbidden.status === 403,
    `status=${forbidden.status}`
  );

  // 2. Format is decided by the bytes
  const fakeImage = await req("/v1/uploads/images", {
    method: "POST",
    token: adminToken,
    body: Buffer.from("this is definitely not an image, it is text"),
    headers: { "Content-Type": "image/png" },
  });
  check(
    "text labelled as image/png is rejected",
    fakeImage.status === 400,
    `status=${fakeImage.status}`
  );

  // 3. A real image is stored and given a public URL
  const png = await req("/v1/uploads/images", {
    method: "POST",
    token: adminToken,
    body: PNG,
    headers: { "Content-Type": "image/png", "X-File-Name": "box.png" },
  });
  const pngUrl = png.json?.data?.url ?? "";
  const pngPath = png.json?.data?.path ?? "";
  check("real PNG uploads", png.status === 201, `status=${png.status}`);
  check(
    "stored under a generated name",
    /^\d{8}-[a-f0-9]{12}\.png$/.test(pngPath),
    pngPath
  );
  check(
    "response carries the public url",
    pngUrl.startsWith("http") && pngUrl.endsWith(`/api/v1/uploads/${pngPath}`),
    pngUrl
  );
  check("byte count reported", png.json?.data?.bytes === PNG.length);
  if (pngPath) cleanup.push(pngPath);

  const jpeg = await req("/v1/uploads/images", {
    method: "POST",
    token: adminToken,
    body: JPEG,
    headers: { "Content-Type": "image/jpeg" },
  });
  check("real JPEG uploads", jpeg.status === 201, `status=${jpeg.status}`);
  check(
    "jpeg extension derived from the bytes",
    String(jpeg.json?.data?.path ?? "").endsWith(".jpg"),
    jpeg.json?.data?.path
  );
  if (jpeg.json?.data?.path) cleanup.push(jpeg.json.data.path);

  // 4. The URL serves the same bytes, with no auth and an immutable cache
  const served = await fetch(pngUrl);
  const servedBytes = Buffer.from(await served.arrayBuffer());
  check("uploaded image is served publicly", served.status === 200, `status=${served.status}`);
  check("served bytes match the upload", servedBytes.equals(PNG));
  check(
    "content type is the real image type",
    served.headers.get("content-type")?.includes("image/png"),
    served.headers.get("content-type") ?? ""
  );
  check(
    "cache header allows permanent caching",
    /immutable/.test(served.headers.get("cache-control") ?? ""),
    served.headers.get("cache-control") ?? ""
  );

  // 5. Size ceiling
  const huge = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
  const tooBig = await req("/v1/uploads/images", {
    method: "POST",
    token: adminToken,
    body: huge,
    headers: { "Content-Type": "image/png" },
  });
  check("files over 5 MB are refused", tooBig.status === 400, `status=${tooBig.status}`);

  // 6. The file route only serves stored names
  for (const name of ["nope.png", "20260929-aaaaaaaaaaaa.png", "..%2f..%2fpackage.json"]) {
    const probe = await fetch(`${BASE}/v1/uploads/${name}`);
    check(`GET /uploads/${name} → 404`, probe.status === 404, `status=${probe.status}`);
  }
} finally {
  for (const name of cleanup) {
    await unlink(resolve(UPLOAD_DIR, name)).catch(() => {});
  }
  if (cleanup.length) console.log(`🧹 removed ${cleanup.length} uploaded test file(s)`);
}

console.log(
  failures ? `\n❌ ${failures} check(s) failed` : "\n✅ all upload checks passed"
);
process.exit(failures ? 1 : 0);
