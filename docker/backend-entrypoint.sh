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
#
# A *failed* migration is repaired rather than retried. `prisma migrate deploy`
# answers error P3009 and refuses to apply anything while a migration is recorded
# as failed in `_prisma_migrations`, and no amount of retrying clears that: this
# is what a database built with `prisma db push` hits the first time it meets the
# migration history. So when P3009 appears, prisma/recover-failed-migration.mjs
# checks which of that migration's objects exist in the database and either
# baselines it as applied (all of them) or marks it rolled back so `migrate
# deploy` applies it again (none of them). Anything in between - a half-applied
# migration, or statements the checker does not understand - stops the deploy
# with the exact commands a human needs, instead of guessing.
set -eu

MIGRATE_MAX_ATTEMPTS="${MIGRATE_MAX_ATTEMPTS:-6}"
MIGRATE_MAX_RECOVERY_ROUNDS="${MIGRATE_MAX_RECOVERY_ROUNDS:-6}"
MIGRATE_RECOVERY="${MIGRATE_RECOVERY:-auto}"

print_recovery_help() {
  # Quoted heredoc: the text must reach the log verbatim.
  cat >&2 <<'EOF'
[entrypoint]
[entrypoint] how to resolve a failed migration by hand - run one of these against the
[entrypoint] same DATABASE_URL (a one-off container of this image works):
[entrypoint]
[entrypoint]   npx prisma migrate resolve --applied <migration>       # its objects already exist
[entrypoint]   npx prisma migrate resolve --rolled-back <migration>   # none of them were created
[entrypoint]
[entrypoint] See docs/deploy-docker.md ("A migration is recorded as failed") for the
[entrypoint] full procedure. Set MIGRATE_RECOVERY=off to disable the automatic repairs.
EOF
}

# Prisma prints: The `20260826132618_onito_init` migration started at 2026-... UTC failed
failed_migration_name() {
  printf '%s\n' "$1" | sed -n 's/.*`\([^`]*\)` migration started.*/\1/p' | head -n 1
}

# 0 = schema is up to date, 1 = retryable failure, 2 = P3009 (a migration failed)
migrate_deploy() {
  if output="$(npx prisma migrate deploy 2>&1)"; then
    printf '%s\n' "$output"
    echo "[entrypoint] database schema is up to date"
    return 0
  fi

  printf '%s\n' "$output" >&2
  case "$output" in
    *P3009*) return 2 ;;
    *) return 1 ;;
  esac
}

if [ "${RUN_MIGRATIONS:-true}" = "false" ]; then
  echo "[entrypoint] RUN_MIGRATIONS=false - skipping prisma migrate deploy"
else
  attempt=1
  recovery_round=0

  while :; do
    status=0
    migrate_deploy || status=$?

    if [ "$status" -eq 0 ]; then
      break
    fi

    if [ "$status" -eq 2 ]; then
      failed="$(failed_migration_name "$output")"
      recovery_round=$((recovery_round + 1))

      if [ -z "$failed" ]; then
        echo "[entrypoint] P3009 reported but the failed migration name could not be read" >&2
        print_recovery_help
        exit 1
      fi

      if [ "$MIGRATE_RECOVERY" = "off" ] || [ "$recovery_round" -gt "$MIGRATE_MAX_RECOVERY_ROUNDS" ]; then
        echo "[entrypoint] ${failed} is recorded as failed and will not be resolved automatically" >&2
        print_recovery_help
        exit 1
      fi

      echo "[entrypoint] ${failed} is recorded as failed in _prisma_migrations; checking the database" >&2

      plan=""
      if ! plan="$(node prisma/recover-failed-migration.mjs "$failed")"; then
        echo "[entrypoint] could not inspect the database state of ${failed}" >&2
        print_recovery_help
        exit 1
      fi
      printf '%s\n' "$plan" >&2

      case "$(printf '%s\n' "$plan" | sed -n 's/^decision=//p')" in
        applied)
          echo "[entrypoint] every object of ${failed} already exists - baselining it as applied"
          resolve_flag=--applied
          ;;
        rolled-back)
          echo "[entrypoint] none of ${failed}'s objects exist - marking it rolled back, it will be applied again"
          resolve_flag=--rolled-back
          ;;
        *)
          echo "[entrypoint] ${failed} looks only partly applied (or uses SQL this checker does not understand)" >&2
          echo "[entrypoint] refusing to guess - this one needs a human" >&2
          print_recovery_help
          exit 1
          ;;
      esac

      if ! npx prisma migrate resolve "$resolve_flag" "$failed"; then
        echo "[entrypoint] prisma migrate resolve ${resolve_flag} ${failed} failed" >&2
        print_recovery_help
        exit 1
      fi

      # Fresh budget for the deploy that now re-runs the remaining migrations.
      attempt=1
      continue
    fi

    if [ "$attempt" -ge "$MIGRATE_MAX_ATTEMPTS" ]; then
      echo "[entrypoint] prisma migrate deploy failed after ${attempt} attempts - aborting" >&2
      exit 1
    fi

    # The database may still be starting up (fresh compose up with a bundled
    # Postgres), so retry with a fixed delay before giving up.
    echo "[entrypoint] migrate deploy failed (attempt ${attempt}/${MIGRATE_MAX_ATTEMPTS}); retrying in 5s" >&2
    attempt=$((attempt + 1))
    sleep 5
  done
fi

exec node dist/main.js
