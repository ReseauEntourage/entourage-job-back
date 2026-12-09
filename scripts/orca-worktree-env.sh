# Allocates a "slot" (1..99) per Orca worktree and offsets local ports with it, so several
# worktrees can run servers / docker stacks / tests at the same time.
# Slots are shared with entourage-job-front (see scripts/orca-slots.sh): same key => same
# slot. Set ORCA_PORT_KEY to force the key when the branch names differ.
# Docker containers are never started here: they start on demand (pnpm api:dev:docker…).
# scripts/orca-worktree-cleanup.sh releases everything when the worktree is deleted.

# shellcheck source=scripts/orca-slots.sh
. "$(dirname "$0")/orca-slots.sh"

if orca_slots_is_main_checkout; then
  echo "[orca-ports] main checkout: default ports kept"
  exit 0
fi

KEY=$(orca_slots_key)
orca_slots_allocate "$KEY" || exit 1
SLOT=$ORCA_SLOT
orca_slots_ports "$SLOT"
echo "[orca-ports] key '$KEY' -> slot $SLOT (front $FRONT_PORT, api $API_PORT)"

# --- repo-specific ---------------------------------------------------------------
set_env PORT "$API_PORT"
set_env WORKER_PORT "$((5100 + SLOT))"
set_env FRONT_URL "http://localhost:$FRONT_PORT"
set_env LINKEDIN_REDIRECT_URI "http://localhost:$FRONT_PORT/auth/linkedin/callback"

# Docker compose: separate project (own containers, network and volumes => own databases)
# and host ports shifted by the slot. Read by docker-compose*.yml.
set_env COMPOSE_PROJECT_NAME "entourage-job-back-wt$SLOT"
set_env CONTAINER_PREFIX "wt$SLOT-"
set_env DB_HOST_PORT "$((6000 + SLOT))"
set_env REDIS_HOST_PORT "$((6100 + SLOT))"
set_env DB_TEST_HOST_PORT "$((6200 + SLOT))"
set_env DD_STATSD_HOST_PORT "$((6300 + SLOT))"
set_env DD_APM_HOST_PORT "$((6400 + SLOT))"
# Smaller Postgres memory than the main checkout (3GB): several stacks share the Docker VM.
set_env PG_SHARED_BUFFERS "256MB"

# .env.test is left untouched on purpose: its DATABASE_URL targets db-test inside the compose
# network (pnpm test:e2e:docker). To run the suite outside Docker, point it at the host port:
echo "[orca-ports] local e2e: DATABASE_URL=postgres://entourage_pro:entourage_pro@localhost:$((6200 + SLOT))/entourage_pro_test"
