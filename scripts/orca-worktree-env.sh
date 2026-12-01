# Allocates a "slot" (1..99) per Orca worktree and offsets local ports with it, so several
# worktrees can run servers / docker stacks / tests at the same time.
# The slot is keyed by branch name in a registry shared by entourage-job-back and
# entourage-job-front: same branch name => same slot, so a front and a back worktree talk
# to each other. Set ORCA_PORT_KEY to force the key when the branch names differ.
#
# The block up to the "repo-specific" marker is identical in both repos: keep them in sync.

REGISTRY="${ORCA_PORT_REGISTRY:-$HOME/.entourage-orca-port-slots}"
LOCK="$REGISTRY.lock"

# Main checkout keeps the default ports.
if [ -n "$ORCA_ROOT_PATH" ] && [ "$(pwd -P)" = "$(cd "$ORCA_ROOT_PATH" && pwd -P)" ]; then
  echo "[orca-ports] main checkout: default ports kept"
  exit 0
fi

KEY="${ORCA_PORT_KEY:-$(git rev-parse --abbrev-ref HEAD)}"

fail() {
  echo "[orca-ports] $1" >&2
  exit 1
}

[ -d "$(dirname "$REGISTRY")" ] && [ -w "$(dirname "$REGISTRY")" ] ||
  fail "cannot write next to $REGISTRY"

# Cross-process lock: mkdir is atomic, and the owner writes its PID inside the lock.
# A lock is only taken over when its owner is provably dead (kill -0 fails): a slow but
# live owner is waited for, never evicted. Cleanup only removes a lock we still own.
release_lock() {
  [ "$(cat "$LOCK/pid" 2>/dev/null)" = "$$" ] && rm -rf "$LOCK"
}

tries=0
until mkdir "$LOCK" 2>/dev/null; do
  owner=$(cat "$LOCK/pid" 2>/dev/null)
  if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
    # Owner is dead: remove its lock, but only if nobody replaced it since we read it.
    [ "$(cat "$LOCK/pid" 2>/dev/null)" = "$owner" ] && rm -rf "$LOCK"
    continue
  fi
  tries=$((tries + 1))
  [ "$tries" -le 600 ] || fail "lock $LOCK still held by pid ${owner:-unknown} after 60s: remove it if that process is gone"
  sleep 0.1
done
echo "$$" > "$LOCK/pid" || { rm -rf "$LOCK"; fail "cannot write $LOCK/pid"; }
trap release_lock EXIT INT TERM

touch "$REGISTRY" || fail "cannot create $REGISTRY"
SLOT=$(awk -v k="$KEY" '$1 == k { print $2; exit }' "$REGISTRY") || fail "cannot read $REGISTRY"
if [ -z "$SLOT" ]; then
  SLOT=1
  while awk -v s="$SLOT" '$2 == s { found = 1 } END { exit !found }' "$REGISTRY"; do
    SLOT=$((SLOT + 1))
  done
  [ "$SLOT" -le 99 ] || fail "no free slot left in $REGISTRY: remove stale lines"
  # A slot that is not persisted would be handed out again: a write failure must stop the setup.
  echo "$KEY $SLOT" >> "$REGISTRY" || fail "cannot write to $REGISTRY"
fi

release_lock
trap - EXIT INT TERM

# set_env KEY VALUE: create or replace KEY in ./.env
set_env() {
  touch .env
  # .env may lack a trailing newline: avoid gluing the new line to the last one
  [ -n "$(tail -c1 .env)" ] && echo >> .env
  if grep -q "^$1=" .env; then
    sed -i.bak "s|^$1=.*|$1=$2|" .env && rm -f .env.bak
  else
    printf '%s=%s\n' "$1" "$2" >> .env
  fi
}

FRONT_PORT=$((4000 + SLOT))
API_PORT=$((5000 + SLOT))
echo "[orca-ports] branch '$KEY' -> slot $SLOT (front $FRONT_PORT, api $API_PORT)"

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

# .env.test is left untouched on purpose: its DATABASE_URL targets db-test inside the compose
# network (pnpm test:e2e:docker). To run the suite outside Docker, point it at the host port:
echo "[orca-ports] local e2e: DATABASE_URL=postgres://entourage_pro:entourage_pro@localhost:$((6200 + SLOT))/entourage_pro_test"
