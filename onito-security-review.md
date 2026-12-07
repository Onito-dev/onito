# Onito security review

Repo: github.com/Onito-dev/onito, commit `0075c8f` ("fix"), reviewed 2026-12-07.
Scope: backend (NestJS/Fastify/Prisma), storefront API routes, admin and publisher panel proxies, Docker/compose, dependencies.
Method: code read plus `npm audit` of the lockfile. Nothing was run against the live site.

Overall the code is careful. Payment callbacks (Digipay, Torob Pay) verify server-to-server with nonces, amount checks and per-order locks. Coupons are row-locked, uploads sniff magic bytes with safe file names, orders are priced on the server, ownership is checked on orders, installments, reviews, notifications and sessions, publisher data is scoped, and production refuses to boot with placeholder secrets. The problems below are the gaps.

---

## 1. CRITICAL: Next.js 16.3.2 has published remote-code-execution bugs

`package-lock.json` locks `next@16.3.2`. Advisories for 16.0.0–16.4.4 include unauthenticated RCE in the image optimizer (AVIF) and in `next/og` ImageResponse. The storefront uses `next/og` in `app/opengraph-image.tsx`.

**Fix:** upgrade `next` to 16.4.5 or later in the root and in both panels, then redeploy. In the same pass:
- `fastify` to 5.12.8: its advisories include an auth bypass via malformed URLs and X-Forwarded-* spoofing.
- `@nestjs/platform-fastify` to 11.2.9 or later.
- `sharp` to 0.35.6.

`npm audit --omit=dev` reports 12 issues: 1 critical, 11 high.

## 2. HIGH: login and OTP can be tried without limit (IP spoofing)

- `apps/backend/src/main.ts`: `trustProxy: true` trusts every `X-Forwarded-For` hop, so `request.ip` is whatever the client writes in that header. The only rate limit is per IP, so changing the header on each request means no limit at all.
- The admin and publisher proxies (`apps/*/src/app/backend-api/[...path]/route.ts`) forward the browser's headers unchanged, including a fake `X-Forwarded-For`.
- `docker-compose.yaml` publishes `4000:4000`, so the API is also reachable directly, without the HTTPS proxy.
- The reverse problem: the storefront proxy (`src/lib/backend-proxy.ts`) sends no client IP, so every shopper shares a single 600/min bucket.
- `login` has no per-account attempt limit.

**Result:** admin, super_admin and publisher passwords can be brute-forced through admin.onito.ir. Customer OTP guessing is limited only by whatever the external sms-gateway enforces.

**Fix:**
- Set `trustProxy` to the real hop count (e.g. `1` for Traefik only) or to Traefik's network.
- In the panel proxies, drop the incoming `x-forwarded-for`/`x-real-ip` and send your own.
- In the storefront proxy, forward the client IP.
- Remove the `4000:4000` port mapping.
- Add a per-phone limit on `/v1/auth/login` and `/v1/auth/register`, e.g. 5 failures per 15 minutes, then a lockout.

## 3. HIGH: anyone can register someone else's phone number (no SMS needed)

`auth.service.ts` `register()`: when the phone isn't registered yet, a **password alone** creates the account. The schema allows `password` without `otp`. Nobody has proved they own the number.

Attack:
1. An attacker pre-registers a victim's number with a password.
2. Later the victim signs in with an OTP, which signs them into that same account (the `existing && dto.otp` branch). They add addresses, wallet money and orders.
3. The attacker still has the password and sees all of it.

The Telegram link (`app/api/auth/telegram-link`) also signs the account's phone, so a squatted number can be linked to the attacker's Telegram.

**Fix:** require a valid OTP for every registration. Allow setting a password only after that. Optionally, clear any password when an OTP login claims an account that has never been verified.

## 4. HIGH: wallet balance can be spent twice

The balance is read, compared, then decremented in separate statements, with no row lock and no `CHECK (balance_toman >= 0)` in the migrations:
- `orders.service.ts` ~1413 (check) and ~1514 (`decrement: finalPayable`)
- `installments.service.ts` ~378–387 (`settleAdvanceFromWallet`)

Two checkouts sent at the same moment both pass the check, and the balance goes negative, so goods ship without payment. `wallet.service.ts:168` already does this correctly.

**Fix:** use the same pattern:
```ts
const { count } = await tx.wallet.updateMany({
  where: { customerId, balanceToman: { gte: amount } },
  data: { balanceToman: { decrement: amount } },
});
if (count !== 1) throw new BadRequestException("موجودی کیف پول کافی نیست.");
```
Add a migration with `ALTER TABLE wallets ADD CONSTRAINT wallet_balance_nonneg CHECK (balance_toman >= 0);` as a backstop.

## 5. MEDIUM: a receipt "image" can be any URL

- `createOrderBodySchema.receiptImageUrl` is `z.string()`, with no checks at all.
- `uploadReceiptBodySchema` only requires `.url()`.

A customer can point the receipt at their own server, show staff a convincing receipt, and change the image after it's approved. Disputes then have no trustworthy evidence. React 19 blocks `javascript:` links, so this isn't an XSS.

**Fix:** accept only URLs your upload endpoint produced, i.e. the path `/api/v1/uploads/` followed by a name matching `STORED_NAME`. Store just the file name.

## 6. MEDIUM: suspended accounts can still get in

- `login()` checks `status === "suspended"`.
- `register()` with an existing number plus an OTP goes through `signIn()`, which doesn't check status.
- `refresh()` doesn't check status either, so a suspended user keeps refreshing for 7 days.

**Fix:** check status in `signIn()` and `refresh()`, and revoke refresh tokens when someone is suspended.

## 7. LOW / hardening

- `GET /api/health/system` is open to any logged-in customer and returns DB error text and process details. It should require an admin permission.
- CORS allows `http://` onito.ir subdomains and `localhost`, with cookies, in production. Limit those to `https://` and to development only.
- Admin and storefront tokens, including the 7-day refresh token, live in `localStorage`. No XSS was found, but if one ever appears it means full account takeover. Consider HttpOnly cookies for the panels.
- Receipt images (bank card details) are served without a login check. The file names are random (48 bits) so guessing them is impractical, but checking ownership would be better.
- `.github/context-mode/sessions/*.json` (tool stats) are committed. They're harmless, but should be in `.gitignore`.

## Checked and fine

- Payments: Digipay and Torob Pay callbacks, verify, refunds and reconciliation.
- Coupon limits.
- Order pricing (server-side). `markAsPaid` can't be set from checkout.
- Ownership checks: orders, installments, reviews, notifications, game sessions, rewards, addresses.
- Publisher data scoping.
- Uploads: type sniffing, path traversal.
- JSON-LD escaping.
- Production secret guard.
- Separate secrets for access and refresh tokens, plus refresh rotation.
- Torob feed token guard.
- No secrets in git history.
