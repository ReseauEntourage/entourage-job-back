# Releases what scripts/orca-worktree-env.sh set up for this worktree: the docker compose
# project (containers, network, volumes), the processes still listening on the slot's
# ports, and the slot itself in the registry. Run by Orca when the worktree is deleted
# (orca.yaml, scripts.archive) and by entourage-specs' tools/orca-archive.sh; safe to run
# again by hand. Always exits 0: a cleanup must never block a deletion.
#
# Usage: sh scripts/orca-worktree-cleanup.sh [--keep-volumes | --keep-slot]
#   --keep-volumes  the worktree stays on disk: stop the containers, keep volumes and slot
#   --keep-slot     remove containers and volumes, but keep the slot (another worktree of
#                   the same key is kept)

# shellcheck source=scripts/orca-slots.sh
. "$(dirname "$0")/orca-slots.sh"

KEEP_VOLUMES=0
KEEP_SLOT=0
case "${1:-}" in
  --keep-volumes) KEEP_VOLUMES=1; KEEP_SLOT=1 ;;
  --keep-slot) KEEP_SLOT=1 ;;
esac

if orca_slots_is_main_checkout; then
  echo "[orca-cleanup] main checkout: nothing to clean"
  exit 0
fi

KEY=$(orca_slots_key)
SLOT=$(orca_slots_get "$KEY")
REGISTERED=$SLOT
if [ -z "$SLOT" ]; then
  # Slot already released (e.g. by the front of the same worktree): read it back from .env.
  API=$(orca_slots_env_get PORT)
  case "$API" in
    50[0-9][0-9]) [ "$API" -gt 5000 ] && SLOT=$((API - 5000)) ;;
  esac
fi

# Never touch a project that is not a worktree one: the default project is the main checkout's.
PROJECT=$(orca_slots_env_get COMPOSE_PROJECT_NAME)
[ -z "$PROJECT" ] && [ -n "$SLOT" ] && PROJECT="entourage-job-back-wt$SLOT"
case "$PROJECT" in
  entourage-job-back-wt[0-9]*) ;;
  *) PROJECT= ;;
esac

if [ -z "$PROJECT" ]; then
  echo "[orca-cleanup] no worktree docker project found: containers left alone"
elif ! docker info >/dev/null 2>&1; then
  echo "[orca-cleanup] docker is not running: project $PROJECT not removed (run this script again later)"
elif [ "$KEEP_VOLUMES" = 1 ]; then
  docker compose -p "$PROJECT" --profile datadog down --remove-orphans ||
    echo "[orca-cleanup] could not stop project $PROJECT"
else
  docker compose -p "$PROJECT" --profile datadog down --volumes --remove-orphans ||
    echo "[orca-cleanup] could not remove project $PROJECT"
fi

if [ -n "$SLOT" ]; then
  orca_slots_free_ports "$((5000 + SLOT))" "$((5100 + SLOT))" "$((6000 + SLOT))" \
    "$((6100 + SLOT))" "$((6200 + SLOT))" "$((6300 + SLOT))" "$((6400 + SLOT))"
else
  echo "[orca-cleanup] no slot found for '$KEY': ports not checked"
fi

if [ "$KEEP_SLOT" = 0 ] && [ -n "$REGISTERED" ]; then
  orca_slots_remove "$KEY" && echo "[orca-cleanup] slot of '$KEY' released"
fi

exit 0
