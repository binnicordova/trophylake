#!/usr/bin/env bash
# Push the frozen store kit (store/) to Google Play with gpc. Decisions are made before release day;
# this script only executes them. See store/README.md and docs/release.md.
#
#   scripts/release.sh <track> --check [--aab app.aab]     kit schema + gpc listings lint (+ gpc validate with an AAB). No network writes.
#   scripts/release.sh <track> --dry-run --aab app.aab     every step's dry-run variant only.
#   scripts/release.sh <track> --aab app.aab               dry-run then real, step by step. Stops on the first error.
#
# Real and dry runs refuse unless HEAD is a `store-v<version>` tag on main's history and every
# chrome_steps item in store/release.yaml is done. One JSON line per step goes to store/logs/<ts>.jsonl.
# The Play key is only ever passed by path (GPC_SERVICE_ACCOUNT); it is never read or printed.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"

usage() { sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

TRACK="" MODE=real AAB="${AAB:-}"
while [ $# -gt 0 ]; do
  case "$1" in
    --check) MODE=check ;;
    --dry-run) MODE=dry ;;
    --aab) AAB="${2:?--aab needs a path}"; shift ;;
    -h|--help) usage ;;
    -*) echo "unknown option: $1" >&2; usage ;;
    *) [ -z "$TRACK" ] && TRACK="$1" || usage ;;
  esac
  shift
done
[ -n "$TRACK" ] || usage

for bin in jq ruby gpc git; do command -v "$bin" >/dev/null || { echo "missing tool: $bin" >&2; exit 2; }; done

export NODE_USE_ENV_PROXY=1 GPC_NO_INTERACTIVE=1

KIT=store/release.yaml
LOG_DIR=store/logs
LOG="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ).jsonl"
mkdir -p "$LOG_DIR"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# log <step> <status> [detail]   status: ok | skipped | error
log() {
  jq -nc --arg ts "$(date -u +%FT%TZ)" --arg step "$1" --arg status "$2" --arg detail "${3:-}" --arg mode "$MODE" \
    '{ts:$ts,mode:$mode,step:$step,status:$status,detail:$detail}' | tee -a "$LOG"
}
fail() { log "$1" error "$2" >/dev/null; echo "release.sh: $1: $2" >&2; exit 1; }

# run <step> <cmd...>: run a command, keep output out of the terminal, log the outcome, stop on error.
# Output is trimmed and the key path is masked before it reaches the log.
run() {
  local step="$1"; shift
  local out rc=0
  out=$("$@" 2>&1) || rc=$?
  out=$(printf '%s' "$out" | tr -d '\r' | tail -c 400 | sed "s#${GPC_SERVICE_ACCOUNT:-__none__}#<key>#g")
  if [ "$rc" -ne 0 ]; then fail "$step" "exit $rc: $out"; fi
  log "$step" ok "$out" >/dev/null
  echo "ok  $step"
}

# ---------- 1. kit schema ----------
[ -f "$KIT" ] || fail kit "missing $KIT"
M=$(ruby -ryaml -rjson -e 'puts JSON.generate(YAML.safe_load(File.read(ARGV[0])))' "$KIT") || fail kit "$KIT is not valid YAML"
m() { jq -r "$1" <<<"$M"; }

check_kit() {
  jq -e '
    (.package|type=="string" and test("^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$")) and
    (.version|type=="string" and test("^[0-9]+\\.[0-9]+\\.[0-9]+$")) and
    (.versionCode|type=="number" and .==floor and .>0) and
    (.track|IN("internal","alpha","beta","production")) and
    (.rollout|type=="number" and .==floor and .>=1 and .<=100) and
    (.ai_generated_images|type=="boolean") and
    ([.notes_dir,.metadata_dir,.data_safety,.products]|all(type=="string")) and
    (.chrome_steps|type=="array" and length>0 and all(
      (.id|type=="string") and (.what|type=="string") and (.done|type=="boolean")
      and (if .done then ((.by|type=="string" and length>0) and (.date|type=="string" and test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$"))) else true end)))
  ' <<<"$M" >/dev/null || fail kit "$KIT failed the schema check (see store/README.md)"

  local pkg ver vc md ds pr notes
  pkg=$(m .package); ver=$(m .version); vc=$(m .versionCode); md=$(m .metadata_dir); ds=$(m .data_safety); pr=$(m .products)
  [ "$(jq -r .expo.android.package app.json)" = "$pkg" ] || fail kit "package differs from app.json"
  [ "$(jq -r .expo.version app.json)" = "$ver" ] || fail kit "version differs from app.json"
  [ "$(jq -r .expo.android.versionCode app.json)" = "$vc" ] || fail kit "versionCode differs from app.json"
  for f in title short_description full_description; do
    [ -s "$md/en-US/$f.txt" ] || fail kit "missing $md/en-US/$f.txt"
  done
  notes="$md/en-US/changelogs/$vc.txt"
  [ -s "$notes" ] || fail kit "missing release notes $notes"
  [ "$(wc -m <"$notes" | tr -d ' ')" -le 500 ] || fail kit "$notes is over 500 characters"
  [ -s "$ds" ] || fail kit "missing $ds"
  jq -e '.products|type=="array" and all(.productId|type=="string")' "$pr" >/dev/null || fail kit "$pr is not a valid product list"
  log kit ok "schema ok: $pkg $ver ($vc) -> $(m .track) $(m .rollout)%" >/dev/null
  echo "ok  kit schema"
}

check_kit
[ "$TRACK" = "$(m .track)" ] || fail kit "track argument '$TRACK' differs from release.yaml track '$(m .track)'"

PKG=$(m .package); VC=$(m .versionCode); MD=$(m .metadata_dir); VER=$(m .version)
export GPC_APP="$PKG"

run listings-lint gpc listings lint --dir "$MD"

# ---------- --check ends here: no credentials, no network writes ----------
if [ "$MODE" = check ]; then
  if [ -n "$AAB" ]; then
    [ -f "$AAB" ] || fail validate "AAB not found: $AAB"
    run preflight gpc preflight "$AAB" --fail-on error
    run validate gpc validate "$AAB" --track "$TRACK"
  else
    log validate skipped "no AAB given" >/dev/null; echo "--  validate (no AAB)"
  fi
  echo "check passed. log: $LOG"
  exit 0
fi

# ---------- 2. guards for dry-run and real runs ----------
[ -n "${GPC_SERVICE_ACCOUNT:-}" ] && [ -f "$GPC_SERVICE_ACCOUNT" ] || fail guard "set GPC_SERVICE_ACCOUNT to the Play key path (never print it)"
[ -n "$AAB" ] && [ -f "$AAB" ] || fail guard "pass the release bundle: --aab path/to/app.aab"

TAG="store-v$VER"
[ "$(git rev-parse HEAD)" = "$(git rev-parse -q --verify "refs/tags/$TAG^{commit}" || echo none)" ] \
  || fail guard "HEAD is not the commit tagged $TAG (frozen kit = tag $TAG on merged main)"
git fetch -q origin main || fail guard "cannot fetch origin/main"
git merge-base --is-ancestor HEAD origin/main || fail guard "$TAG is not on main's history"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail guard "working tree has local changes"
PENDING=$(jq -r '[.chrome_steps[]|select(.done|not)|.id]|join(",")' <<<"$M")
[ -z "$PENDING" ] || fail guard "chrome_steps not done: $PENDING"
log guard ok "tag $TAG on main, chrome steps done" >/dev/null; echo "ok  guard"

# Release notes staged the way gpc wants them: <dir>/<lang>.txt
NOTES="$TMP/notes"; mkdir -p "$NOTES"
for d in "$MD"/*/; do
  l=$(basename "$d"); [ -f "$d/changelogs/$VC.txt" ] && cp "$d/changelogs/$VC.txt" "$NOTES/$l.txt"
done
[ -f "$NOTES/en-US.txt" ] || fail notes "no en-US release notes staged"

IMG_FLAGS=(); [ "$(m .ai_generated_images)" = true ] && IMG_FLAGS=(--ai-generated)

# dual <step> <gpc args...>: dry-run first, then (real mode only) the real call.
dual() {
  local step="$1"; shift
  run "$step:dry-run" gpc --dry-run "$@"
  [ "$MODE" = dry ] || run "$step" gpc "$@"
}

# ---------- 3. steps ----------
run preflight gpc preflight "$AAB" --fail-on error
run validate gpc validate "$AAB" --track "$TRACK" --notes-dir "$NOTES"
dual listings-push listings push --dir "$MD" --error-if-in-review
dual images-sync listings images sync --dir "$MD" --lang en-US ${IMG_FLAGS[@]+"${IMG_FLAGS[@]}"} --error-if-in-review
dual data-safety data-safety update --file "$(m .data_safety)"

# Products: gpc otp needs a financial permission the service account lacks on purpose (AIN-176).
# If it can't read them, report the Chrome step and carry on; never fail the release for it.
PRODUCTS=$(m .products)
if out=$(gpc otp list 2>&1); then
  for id in $(jq -r '.products[].productId' "$PRODUCTS"); do
    if printf '%s' "$out" | grep -q "\b$id\b"; then
      log "products:$id" skipped "already exists" >/dev/null; echo "--  products:$id exists"
    else
      jq --arg id "$id" '.products[]|select(.productId==$id)' "$PRODUCTS" >"$TMP/$id.json"
      dual "products:$id" otp create --file "$TMP/$id.json"
    fi
  done
else
  log products skipped "chrome-step: gpc otp not permitted; create via merchant_products chrome step" >/dev/null
  echo "--  products skipped: chrome-step"
fi

# Publish. Skip when this versionCode is already on the track (safe to re-run).
if gpc releases status --track "$TRACK" --json 2>/dev/null | jq -e --arg vc "$VC" 'any(.[]?; (.versionCodes//[])|map(tostring)|index($vc))' >/dev/null; then
  log publish skipped "versionCode $VC already on $TRACK" >/dev/null; echo "--  publish: already on $TRACK"
else
  PUB=(publish "$AAB" --track "$TRACK" --rollout "$(m .rollout)" --notes-dir "$NOTES" --error-if-in-review)
  run publish:validate-only gpc "${PUB[@]}" --validate-only
  [ "$MODE" = dry ] || run publish gpc "${PUB[@]}"
fi

echo "done ($MODE). log: $LOG"
