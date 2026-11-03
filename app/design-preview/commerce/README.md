# Connected checkout in the original design

The new design is the active production storefront at `/`, `/shop`, `/cart`, `/checkout`, `/checkout/payment`, `/orders` and `/account`. The `app/(storefront)` route group preserves a single `StorefrontRuntime` and checkout state across navigation. Its server layout seeds the real catalog; public server pages retain canonical URLs, redirects, metadata, product reviews and JSON-LD.

`src/App` runs as a data/controller layer only. `PreviewStoreProvider` supplies real catalog, customer session, cart, payment plans and order actions to the original design components. `storefront-navigation.tsx` resolves links and router actions to the active base path: the production site uses the root, and the optional `/design-preview` copy stays isolated and noindex. The preview notice is absent from the production site.

- Home, catalog, product, publisher, authentication, account and order pages retain their original CSS modules and layouts. Catalog information is read from the existing APIs; `demo: true` responses are refused by the controller.
- The cart shares `onito-storefront-cart-v1` with the active storefront. The old demonstration cart/provider and sample order data are inactive.
- `ConnectedCheckoutProvider` keeps the shared `useCheckout` model mounted across cart, delivery and payment. Addresses, shipping, coupon checks, wallet and publisher bank details use the same APIs as the active site.
- `ConnectedCommerce` renders the existing commerce design with real calculations and submissions. Discounts and cashback use product snapshots and the shared checkout formulas. Cashback is future wallet credit; it is not deducted from today's payment.
- Product selection supports real editions and backend payment plans. Campaigns support real linked products, add-ons, tiers and payment schedules.
- OTP login/registration, profile updates and addresses use `AuthContext`. Wallet information comes from `useWallet`, including its backend ledger.
- Order lists/details are authenticated. Detail pages revalidate ownership against the order endpoint, show actual shipment tracking and submit installment/payment receipts through the existing server actions. A receipt is never marked approved by the browser.
- Sample result URLs redirect to orders. A registration success screen is shown only after the real order endpoint succeeds.

## Validation

Production promotion was checked with `npm run build`, `npm run typecheck` and `node scripts/check-seo-storefront.mjs`. The SEO suite covers initial HTML, crawlable links, canonical metadata, permanent redirects, 404s and sitemap behavior. The product → cart → checkout/login flow was checked in the browser at root URLs.

`npm run typecheck` checks the frontend. `node scripts/test-connected-checkout.mjs` exercises the local backend using disposable accounts, products and orders, then removes those fixtures. It covers editions, coupon validation, shipping, wallet payments, installment schedules, receipts under review and order tracking. It is not a production SMS or bank-payment test.

The old `live-storefront.tsx` / `live-catalog.tsx` files remain inactive historical integration code; they are not used to render the preview.

## Deployment

Deploy through the existing Docker/Coolify workflow, keeping the production backend and database environment variables. Include the additive `20261103000000_order_item_edition` migration and deploy the backend changes alongside the storefront; the backend entrypoint applies migrations. Do not copy the local database or run demo seeds on production. Production SMS delivery, publisher receipt approval and valid product artwork still need their live-environment checks.
