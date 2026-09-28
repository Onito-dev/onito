#!/bin/sh
# Backend entrypoint: bring the database schema up to date, then start the API.
#
# Migrations used to be a manual post-deploy step, so an image could ship code
# that queried a table the database did not have yet (that is how the missing
# `gateway_otp_requests` table broke SMS login). Running `prisma migrate deploy`
# here makes every deploy self-contained: the container that runs the code is
# the container that migrates for it.
#
# Opt out with RUN_MIGRATIONS=false when migrations are applied by a separate
# release job, or when more than one backend replica boots at once (a migration
# lock would make all but one replica wait or fail).
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "false" ]; then
  echo "[entrypoint] RUN_MIGRATIONS=false - skipping prisma migrate deploy"
else
  attempt=1
  max_attempts="${MIGRATE_MAX_ATTEMPTS:-10}"
  while :; do
    # The local prisma CLI is installed in the image, so this never hits the
    # network; it fails fast if the CLI or schema is missing from the image.
    if npx prisma migrate deploy; then
      echo "[entrypoint] database schema is up to date"
      break
    fi

    if [ "$attempt" -ge "$max_attempts" ]; then
      echo "[entrypoint] prisma migrate deploy failed after ${attempt} attempts - aborting" >&2
      exit 1
    fi

    # The database may still be starting up (fresh compose up with a bundled
    # Postgres), so retry with a fixed delay before giving up.
    echo "[entrypoint] migrate deploy failed (attempt ${attempt}/${max_attempts}); retrying in 5s" >&2
    attempt=$((attempt + 1))
    sleep 5
  done
fi

exec node dist/main.js
