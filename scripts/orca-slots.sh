# Port slots shared by the Orca worktrees of entourage-job-back and entourage-job-front.
# Sourced by scripts/orca-worktree-env.sh (allocation) and scripts/orca-worktree-cleanup.sh.
#
# This file is identical in both repos: keep the two copies in sync.
#
# Registry: one "<key> <slot>" line per worktree, in $ORCA_PORT_REGISTRY
# (default ~/.entourage-orca-port-slots). The key is ORCA_PORT_KEY when set (worktrees
# prepared by entourage-specs pass "specs:<worktree name>"), the branch name otherwise.
# Same key => same slot, so a front and a back worktree talk to each other.

ORCA_SLOTS_REGISTRY="${ORCA_PORT_REGISTRY:-$HOME/.entourage-orca-port-slots}"
ORCA_SLOTS_LOCK="$ORCA_SLOTS_REGISTRY.lock"

orca_slots_log() {
  echo "[orca-ports] $1" >&2
}

# True in the main checkout of the repo, which keeps the default ports.
orca_slots_is_main_checkout() {
  [ -n "$ORCA_ROOT_PATH" ] && [ "$(pwd -P)" = "$(cd "$ORCA_ROOT_PATH" 2>/dev/null && pwd -P)" ]
}

orca_slots_key() {
  echo "${ORCA_PORT_KEY:-$(git rev-parse --abbrev-ref HEAD)}"
}

# Host ports of a slot: FRONT_PORT and API_PORT (read by the scripts that source this file).
# shellcheck disable=SC2034
orca_slots_ports() {
  FRONT_PORT=$((4000 + $1))
  API_PORT=$((5000 + $1))
}

# Cross-process lock: mkdir is atomic, and the owner writes its PID inside the lock.
# A lock is only taken over when its owner is provably dead (kill -0 fails): a slow but
# live owner is waited for, never evicted. Unlocking only removes a lock we still own.
orca_slots_release_lock() {
  [ "$(cat "$ORCA_SLOTS_LOCK/pid" 2>/dev/null)" = "$$" ] && rm -rf "$ORCA_SLOTS_LOCK"
}

orca_slots_lock() {
  if ! [ -d "$(dirname "$ORCA_SLOTS_REGISTRY")" ] || ! [ -w "$(dirname "$ORCA_SLOTS_REGISTRY")" ]; then
    orca_slots_log "cannot write next to $ORCA_SLOTS_REGISTRY"
    return 1
  fi
  _orca_tries=0
  until mkdir "$ORCA_SLOTS_LOCK" 2>/dev/null; do
    _orca_owner=$(cat "$ORCA_SLOTS_LOCK/pid" 2>/dev/null)
    if [ -n "$_orca_owner" ] && ! kill -0 "$_orca_owner" 2>/dev/null; then
      # Owner is dead: remove its lock, but only if nobody replaced it since we read it.
      [ "$(cat "$ORCA_SLOTS_LOCK/pid" 2>/dev/null)" = "$_orca_owner" ] && rm -rf "$ORCA_SLOTS_LOCK"
      continue
    fi
    _orca_tries=$((_orca_tries + 1))
    if [ "$_orca_tries" -gt 600 ]; then
      orca_slots_log "lock $ORCA_SLOTS_LOCK still held by pid ${_orca_owner:-unknown} after 60s: remove it if that process is gone"
      return 1
    fi
    sleep 0.1
  done
  if ! echo "$$" > "$ORCA_SLOTS_LOCK/pid"; then
    rm -rf "$ORCA_SLOTS_LOCK"
    orca_slots_log "cannot write $ORCA_SLOTS_LOCK/pid"
    return 1
  fi
  trap orca_slots_release_lock EXIT INT TERM
}

orca_slots_unlock() {
  orca_slots_release_lock
  trap - EXIT INT TERM
}

# Slot of a key, empty when the key has none.
orca_slots_get() {
  [ -f "$ORCA_SLOTS_REGISTRY" ] || return 0
  awk -v k="$1" '$1 == k { print $2; exit }' "$ORCA_SLOTS_REGISTRY"
}

# Sets ORCA_SLOT to the slot of a key, allocating the first free one (1..99) if needed.
orca_slots_allocate() {
  ORCA_SLOT=
  orca_slots_lock || return 1
  if ! touch "$ORCA_SLOTS_REGISTRY"; then
    orca_slots_unlock
    orca_slots_log "cannot create $ORCA_SLOTS_REGISTRY"
    return 1
  fi
  ORCA_SLOT=$(orca_slots_get "$1")
  if [ -z "$ORCA_SLOT" ]; then
    ORCA_SLOT=1
    while awk -v s="$ORCA_SLOT" '$2 == s { found = 1 } END { exit !found }' "$ORCA_SLOTS_REGISTRY"; do
      ORCA_SLOT=$((ORCA_SLOT + 1))
    done
    if [ "$ORCA_SLOT" -gt 99 ]; then
      orca_slots_unlock
      orca_slots_log "no free slot left in $ORCA_SLOTS_REGISTRY: remove stale lines"
      return 1
    fi
    # A slot that is not persisted would be handed out again: a write failure is an error.
    if ! echo "$1 $ORCA_SLOT" >> "$ORCA_SLOTS_REGISTRY"; then
      orca_slots_unlock
      orca_slots_log "cannot write to $ORCA_SLOTS_REGISTRY"
      return 1
    fi
  fi
  orca_slots_unlock
}

# Removes the line of a key from the registry (no-op when absent).
orca_slots_remove() {
  [ -f "$ORCA_SLOTS_REGISTRY" ] || return 0
  orca_slots_lock || return 1
  _orca_tmp="$ORCA_SLOTS_REGISTRY.tmp.$$"
  if awk -v k="$1" '$1 != k' "$ORCA_SLOTS_REGISTRY" > "$_orca_tmp" && mv "$_orca_tmp" "$ORCA_SLOTS_REGISTRY"; then
    orca_slots_unlock
    return 0
  fi
  rm -f "$_orca_tmp"
  orca_slots_unlock
  orca_slots_log "cannot rewrite $ORCA_SLOTS_REGISTRY"
  return 1
}

# Value of KEY in ./.env, empty when absent.
orca_slots_env_get() {
  [ -f .env ] || return 0
  sed -n "s|^$1=||p" .env | tail -n 1
}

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

# Stops the non-Docker processes listening on the given TCP ports. Docker's own port
# forwarder is never touched: published container ports are freed by `docker compose down`.
orca_slots_free_ports() {
  command -v lsof >/dev/null 2>&1 || { orca_slots_log "lsof not found: ports not checked"; return 0; }
  for _orca_port in "$@"; do
    for _orca_pid in $(lsof -nP -t -iTCP:"$_orca_port" -sTCP:LISTEN 2>/dev/null); do
      _orca_cmd=$(ps -o command= -p "$_orca_pid" 2>/dev/null)
      case "$_orca_cmd" in
        *docker* | *Docker* | *vpnkit*) continue ;;
      esac
      orca_slots_log "port $_orca_port: stopping pid $_orca_pid ($_orca_cmd)"
      kill "$_orca_pid" 2>/dev/null || orca_slots_log "port $_orca_port: cannot stop pid $_orca_pid"
    done
  done
}
