#!/usr/bin/env bash
# Publish a JS-only change to the live store binary: `eas update --channel production`.
#
#   scripts/ota.sh --dry-run "message"   checks only: clean tree, EAS sign-in, fingerprint matches a recorded store build. Publishes nothing.
#   scripts/ota.sh "message"             runs the checks, then publishes.
#
# Use it only when no native code, permission, app config or Expo SDK changed (docs/release.md decision rule).
# One JSON line per step goes to store/logs/<ts>-ota.jsonl (gitignored). The Expo session stays in the
# founder's real home; it is never read or printed.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

DRY=0
if [ "${1:-}" = "--dry-run" ]; then DRY=1; shift; fi
MSG="${*:-}"
[ -n "$MSG" ] || { sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

for bin in jq npx eas git; do command -v "$bin" >/dev/null || { echo "missing tool: $bin" >&2; exit 2; }; done

# The agent sandbox hides the Expo session and can't reach expo.dev without the proxy fix (local-mac-toolchain 0, 2).
[ -d /Users/binnicordova/.expo ] && export HOME=/Users/binnicordova
export NODE_USE_ENV_PROXY=1

LOG_DIR=store/logs; mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ)-ota.jsonl"
log() { jq -nc --arg ts "$(date -u +%FT%TZ)" --arg step "$1" --arg status "$2" --arg detail "${3:-}" --argjson dry "$DRY" \
  '{ts:$ts,dry_run:($dry==1),step:$step,status:$status,detail:$detail}' | tee -a "$LOG"; }
fail() { log "$1" error "$2" >/dev/null; echo "ota.sh: $1: $2" >&2; exit 1; }

[ -z "$(git status --porcelain --untracked-files=no)" ] || fail tree "working tree has local changes"
log tree ok "$(git rev-parse --short HEAD)" >/dev/null

WHO=$(eas whoami 2>&1 | tail -1) || fail eas-login "eas whoami failed"
case "$WHO" in *"Not logged in"*|"") fail eas-login "not signed in to Expo (see local-mac-toolchain section 2)";; esac
log eas-login ok "signed in" >/dev/null

RUNTIME=$(npx expo-updates fingerprint:generate --platform android 2>/dev/null | jq -er .hash) || fail fingerprint "could not compute the Android fingerprint"
jq -e --arg rt "$RUNTIME" 'any(.android[]; .channel=="production" and .runtimeVersion==$rt)' release/store-builds.json >/dev/null \
  || fail fingerprint "runtime $RUNTIME matches no store build in release/store-builds.json: this change needs a new store binary, not an OTA update"
log fingerprint ok "$RUNTIME" >/dev/null

if [ "$DRY" = 1 ]; then echo "dry run passed; nothing published. log: $LOG"; exit 0; fi

OUT=$(eas update --channel production --platform android --message "$MSG" --non-interactive --json 2>&1) \
  || fail publish "$(printf '%s' "$OUT" | tail -c 400)"
log publish ok "$(printf '%s' "$OUT" | jq -c '[.[]?|{id:.id,group:.group}]' 2>/dev/null || printf '%s' "$OUT" | tail -c 200)" >/dev/null
echo "published. log: $LOG"
