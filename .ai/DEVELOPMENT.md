# Local work

Use Node 22+ with project dependencies installed. On a fresh checkout run npm run ai:setup once per repo to generate local files and install non-overwriting Git hooks. Git refreshes on checkout, merge, rewrite and commit. Queries refresh the current repo incrementally. Run npm run ai:watch for live saves outside Git. Run npm run ai:map -- --full after restoring timestamps. Generated files are ignored. No hosted index or model is used.

- npm run ai:find -- shelf --both searches both sibling indexes (refresh the sibling after offline edits).
- node .ai/index.cjs file src/lib/discovery.ts lists definitions, imports, reverse dependencies and literal endpoint hints.
- node .ai/index.cjs api highlights --both and node .ai/index.cjs db GameRoom --both locate contracts. Add --limit=3 to narrow output.
- node .ai/index.cjs tests payments locates likely tests. Check package.json for the actual runner. The index is heuristic, including topic and test associations. CHANGES.md describes the last local refresh, not git status.
- Auto-generated modules and graphs refresh from metadata on saves. Edit this guide and ARCHITECTURE.md manually when conventions change. Local .codegraph remains independent.
- For a source change, inspect git status, run the nearest test, then typecheck the affected workspace. Avoid broad dumps. Never reset a shared DB to fix a test.

## onito

Use npm run db:generate, npm run build:backend, npm run typecheck:backend and npm run test:backend:runtime as relevant. For Windows local startup set ONITO_LOOPBACK_ONLY=true then npm run start:local -w apps/backend. This loads raw workspace TypeScript via tsx. Production uses compiled workspace packages. Use the default Turbopack for the shop on port 3000 with BACKEND_URL pointing to the local API (normally port 4000). The shop proxy.mts may fail in webpack. If worker creation fails lower TOKIO_WORKER_THREADS and RAYON_NUM_THREADS to 2. Verify local database status before running any migration.

## onito-tools

npm run dev (3107), npm run dev:community (3108). For loopback-only use node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port 3107 and add apps/community after dev for port 3108. Set ONITO_BACKEND_URL for both apps, ONITO_DEV_SHOP_ORIGIN for the profile gateway and ONITO_COMMUNITY_CONTENT=database for an imported catalog. A profile 500 can mean the shop is down. Check /api/health on the backend. A guest account 401 is expected.

npm test, npm run typecheck, npm run typecheck:community. Build before npm run test:integration. For read-only aggregate checks and separate rollback coverage see integrations/onito-community/README.md. Never use production as a fixture.
