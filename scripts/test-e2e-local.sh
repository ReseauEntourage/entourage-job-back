#!/bin/sh
# Runs e2e specs with Jest on the host, against the db-test Postgres of
# docker-compose.test.yml: no Node container, no dependency install, no database
# drop. Much faster than test:e2e:docker for one file or a few.
#
#   pnpm test:e2e:local -- --testPathPatterns=tests/checkin
#   pnpm test:e2e:local -- -t "Nom du test"
set -e

cd "$(dirname "$0")/.."

# Host port of db-test: the same variable as docker-compose.test.yml (offset per
# Orca worktree by scripts/orca-worktree-env.sh, which writes it to .env).
if [ -z "$DB_TEST_HOST_PORT" ] && [ -f .env ]; then
  DB_TEST_HOST_PORT=$(sed -n 's/^DB_TEST_HOST_PORT=//p' .env | tail -n 1)
fi
PORT="${DB_TEST_HOST_PORT:-5433}"

export NODE_ENV=dev-test
export DATABASE_URL="postgres://entourage_pro:entourage_pro@localhost:${PORT}/entourage_pro_test"

docker compose -f docker-compose.test.yml up -d db-test

tries=0
until docker compose -f docker-compose.test.yml exec -T db-test \
  pg_isready -U entourage_pro >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 30 ]; then
    echo "db-test is not ready after 30 s" >&2
    exit 1
  fi
  sleep 1
done

# Created on the first run only; migrations are idempotent.
pnpm -s db:create >/dev/null 2>&1 || true
pnpm -s db:migrate

# pnpm may forward the "--" separator of `pnpm test:e2e:local -- …`
[ "$1" = "--" ] && shift

exec pnpm -s jest --config ./tests/jest-e2e.json --runInBand --forceExit "$@"
