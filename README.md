# Onito security fixes

This package is based on commit `0075c8f` of github.com/Onito-dev/onito. The issues and their reasoning are in `onito-security-review.md`.

## How to apply

Option A, the patch (keeps the commit message):
```
git checkout -b security-fixes
git am onito-security-fixes.patch
npm install
```
Option B: copy the `files/` folder over the repo. Then delete `.github/context-mode/` and run `npm install`.

## What changed

1. **Dependencies:** `next` 16.4.5 (root and both panels), `fastify` 5.12.8, `@nestjs/platform-fastify` 11.2.9, `sharp` 0.35.6, plus `npm audit fix` in the lockfile. The only warning left is `zod` (a memory DoS with very large inputs); fixing it needs the zod 4 major upgrade.
2. **IP spoofing and brute force:**
   - The backend trusts only the last `TRUST_PROXY_HOPS` proxies (default 1 = Traefik). **If ArvanCloud sits in front of api.onito.ir, set `TRUST_PROXY_HOPS=2`.**
   - The storefront's login, register and OTP routes forward the visitor's `X-Forwarded-For`.
   - `docker-compose.yaml` binds ports to `127.0.0.1`.
   - In production, CORS allows only `https://*.onito.ir`.
   - Each phone number gets 5 failed passwords or codes per 15 minutes, then a 429 until the window ends. The counter is in memory: correct for one backend instance, and it resets on restart.
3. **Registering needs an SMS code.** `register` without `otp` now returns 400. The storefront already registered only with OTP. `scripts/test-connected-checkout.mjs` still registers with a password and will fail until it's changed.
4. **Suspended accounts** are refused at every sign-in and at token refresh.
5. **Wallet:**
   - Order and first-installment debits are now one conditional `UPDATE … WHERE balance >= amount`.
   - Cashback reversal locks the wallet row first.
   - New migration `20261207000000_wallet_balance_nonnegative` adds `CHECK (balance_toman >= 0) NOT VALID`. It runs on startup like the other migrations; old rows aren't re-checked, so it can't block the deploy.
6. **Receipts:** a receipt URL must be a file this API stored (`/api/v1/uploads/<name>`, the file exists, on an onito.ir or internal host). It's rebuilt on `UPLOAD_PUBLIC_BASE_URL` when that's set.
7. **Other:**
   - `/api/health/system` is staff-only.
   - `.github/context-mode/` is now ignored and removed from git.

## Verified

- `tsc --noEmit` passes for the backend, the storefront, `shared-types` and `api-client`.
- `npm audit --omit=dev` reports only the `zod` warning.
- A Fastify test with a spoofed `X-Forwarded-For: 6.6.6.6, <real>`: the old setting returned `6.6.6.6`; the new one returns the real IP.

**Not run:** the database test scripts and a full Docker build. Run `npm run ci` and a staging deploy before going live.
