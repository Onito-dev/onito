# Logs and health checks

The storefront, backend and both panels use `@onito/logger` for local console
output. Application logs are available in each container's logs in Coolify or
with Docker Compose:

```sh
docker compose logs --tail=100 -f backend storefront admin publisher
```

The logger has no network transport, buffering, retry timers or token settings.
Container log retention is managed by the deployment platform or Docker logging
driver.

## Health endpoints

| Service | Endpoint | Access | Checks |
| --- | --- | --- | --- |
| Storefront | `GET /api/health` | Public | Storefront liveness |
| Backend | `GET /api/health` | Public | Backend liveness; no database query |
| Backend | `GET /api/health/system` | Valid authenticated session | Database round-trip, process uptime, memory and OTP validation contract |

Docker healthchecks continue to probe backend liveness and the root page of
each Next.js service. An external uptime check can probe public liveness without
access to authenticated diagnostics.

## Migrating an existing deployment

The standalone monitor application was removed on 2026-10-29. Redeploy all four
remaining services so their loggers no longer attempt remote delivery.

- For Docker Compose, deploy with `docker compose up -d --build --remove-orphans`
  to remove the old monitor container. This leaves existing named volumes intact.
- For separate Coolify applications, stop and remove the old monitor application
  and its public domain route.
- Remove obsolete `MONITOR_*` and `NEXT_PUBLIC_MONITOR_*` variables from service
  settings. No shared logging token is needed.
- The former monitor data volume can be retained as an archive until its old
  logs are no longer needed. Product uploads remain on `backend-uploads`.
