#!/usr/bin/env bash
# Run the daemon built from this working copy against a throwaway board under
# .dev/, so it never shares a store, lock, bot state, logs or port with the
# installed daemon. The first run copies the live config with auto_pick_up and
# notifications forced off and its own tmux session, then seeds the board with
# the live tickets. Delete .dev/ to start over, or edit .dev/config.yaml to
# change the dev board.
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

dev=${KABAN_DEV_DIR:-$PWD/.dev}
port=${KABAN_DEV_PORT:-8081}

live_config() {
    if [[ -n ${KABAN_CONFIG:-} ]]; then
        echo "$KABAN_CONFIG"
        return
    fi
    local xdg=${XDG_CONFIG_HOME:-$HOME/.config}
    local f
    for f in ./.kaban/config.yaml "$xdg/kaban/config.yaml" "$HOME/.config/kaban/config.yaml"; do
        if [[ -f $f ]]; then
            echo "$f"
            return
        fi
    done
    echo "hack/dev.sh: no kaban config found; run 'kaban setup' first" >&2
    exit 1
}

if [[ ! -f $dev/config.yaml ]]; then
    src=$(live_config)
    mkdir -p "$dev/tickets" "$dev/logs" "$dev/worktrees"
    {
        printf 'tickets_dir: %s\nlogs_dir: %s\nworktrees_dir: %s\nauto_pick_up: false\ntmux_session: kaban-dev\n' \
            "$dev/tickets" "$dev/logs" "$dev/worktrees"
        # Within the notifications block, replace any enabled: with enabled: false
        # so the dev daemon never posts to the live channels.
        grep -vE '^(tickets_dir|logs_dir|worktrees_dir|auto_pick_up|tmux_session):' "$src" |
            awk '
                /^notifications:/ { print; print "  enabled: false"; in_block = 1; next }
                in_block && /^[^ \t#]/ { in_block = 0 }
                in_block && /^  enabled:/ { next }
                { print }
            '
    } >"$dev/config.yaml"

    live_tickets=${KABAN_TICKETS_DIR:-${TICKETS_DIR:-$(sed -nE "s/^tickets_dir:[[:space:]]*['\"]?([^'\"]*)['\"]?[[:space:]]*$/\1/p" "$src")}}
    live_tickets=${live_tickets/#\~/$HOME}
    if [[ -d $live_tickets ]]; then
        cp "$live_tickets"/*.md "$dev/tickets/" 2>/dev/null || true
    fi
    echo "hack/dev.sh: created $dev from $src" >&2
fi

exec env -u KABAN_TICKETS_DIR -u TICKETS_DIR \
    KABAN_CONFIG="$dev/config.yaml" KABAN_WEB_DIR="$PWD" \
    ./kaban start --port "$port"
