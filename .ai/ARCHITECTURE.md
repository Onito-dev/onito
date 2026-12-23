# Onito boundaries

- Storefront, admin, publisher and Nest API live in onito. The root storefront uses @/ from the repo root. Panels use their own src/. Shared package imports point to packages/*/src.
- onito-tools owns the public /tools UI, quick tools, collection, shared tables and the /community app. @/ resolves from src/ in the corresponding app.
- A browser request through /tools/api/onito/* passes app/api/onito/[...path]/route.ts and src/lib/onito-contract.ts. Server components may call Nest directly. The unified store admin uses apps/admin-panel/src/community/transport.ts with its store session and the same Nest permissions. The standalone app retains its own session and uses apps/community/src/app/api/admin/[...path]/route.ts.
- Edit shared screens in onito-tools/apps/community. Regenerate the admin copies with integrations/onito-community/prepare.mjs and review the manifest before applying. Store navigation and the product assistant live in onito/apps/admin-panel.
- Nest owns /api/v1 and database changes. Follow controller → service → Prisma schema or SQL → migration. A staged schema under integrations is a copy. Keep the main repo authoritative and check manifest hashes before applying a reviewed transfer.
- Personal data flows through account, shelf, session and game-room providers. Public highlights and comments come from the creator controller. Never use database exports or environment values as AI context.
- Diagrams show ownership. Query current edges with file, api or db. Dynamic URLs, runtime imports, re-exports, aliases and inferred tests can require targeted verification.

```mermaid
flowchart LR
  Tools["Tools UI"] --> BFF["Tools BFF"]
  Panel["Community + Studio"] --> Admin["Community proxy"]
  Tools --> SSR["Server components"]
  Shop["Shop + panels"] --> API["Nest /api/v1"]
  BFF --> API
  Admin --> API
  SSR --> API
  API --> DB[(PostgreSQL)]
```
