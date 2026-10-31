#!/usr/bin/env bash
# sync_github.sh - push the current Uplink workspace source to the private GitHub backup.
#
# Usage:  bash scripts/uplink_rebuild/sync_github.sh ["commit message"]
#
# Backs up: src/ public/ prisma/ configs, daemon/GameLink.lua (from Scripts-repo),
#           scripts/uplink_rebuild/ (this toolkit), worklog.md, README.md, RECOVERY.md,
#           platform-infra/ (.zscripts, Caddyfile, db, mini-services, examples, tests, .env)
#           - without .zscripts the Publish button fails (Task 63).
# The token is read from the Scripts-repo remote (or $GITHUB_TOKEN) and never printed.
set -euo pipefail

WS="${UPLINK_WORKSPACE:-/home/z/my-project}"
REPO_DIR="$WS/uplink-repo"
MSG="${1:-sync $(date -u '+%Y-%m-%d %H:%M UTC')}"
REMOTE_NAME="Toluwerr/uplink"

# --- token: Scripts-repo remote embeds it; GITHUB_TOKEN env wins if set ---
TOKEN="${GITHUB_TOKEN:-$(cd "$WS/Scripts-repo" && git remote get-url origin | sed 's|https://||' | cut -d@ -f1)}"
if [ -z "$TOKEN" ]; then
  echo "ERROR: no GitHub token found (Scripts-repo remote missing or GITHUB_TOKEN unset)." >&2
  echo "       Ask the user for their GitHub token once, then retry." >&2
  exit 1
fi
if [ -z "${GITHUB_TOKEN:-}" ]; then export GITHUB_TOKEN="$TOKEN"; fi

# --- first run: clone ---
if [ ! -d "$REPO_DIR/.git" ]; then
  echo ">> $REPO_DIR missing, cloning $REMOTE_NAME ..."
  git clone -q "https://${TOKEN}@github.com/${REMOTE_NAME}.git" "$REPO_DIR"
fi

cd "$REPO_DIR"
git remote set-url origin "https://${TOKEN}@github.com/${REMOTE_NAME}.git" >/dev/null 2>&1 || true

# --- mirror workspace -> repo (never touch .git) ---
rsync -a --delete --exclude='.git' "$WS/src/"            "$REPO_DIR/src/"
rsync -a --delete --exclude='.git' "$WS/public/"         "$REPO_DIR/public/"
rsync -a --delete --exclude='.git' "$WS/scripts/uplink_rebuild/" "$REPO_DIR/scripts/uplink_rebuild/"
mkdir -p "$REPO_DIR/prisma" "$REPO_DIR/daemon"
rsync -a "$WS/prisma/schema.prisma" "$REPO_DIR/prisma/schema.prisma"
rsync -a "$WS/Scripts-repo/GameLink.lua" "$REPO_DIR/daemon/GameLink.lua"
rsync -a "$WS/worklog.md" "$REPO_DIR/worklog.md"
for f in package.json bun.lock next.config.ts tsconfig.json tsconfig.check.json \
         tailwind.config.ts postcss.config.mjs eslint.config.mjs components.json; do
  [ -f "$WS/$f" ] && rsync -a "$WS/$f" "$REPO_DIR/$f"
done

# --- platform infra (Task 63): the Publish pipeline. .zscripts is hidden, so it
# --- is mirrored under platform-infra/ in the repo (restore path is in RECOVERY.md).
mkdir -p "$REPO_DIR/platform-infra"
if [ -d "$WS/.zscripts" ]; then
  rsync -a --delete --exclude='.git' "$WS/.zscripts/" "$REPO_DIR/platform-infra/zscripts/"
fi
for f in Caddyfile .env; do
  [ -f "$WS/$f" ] && rsync -a "$WS/$f" "$REPO_DIR/platform-infra/$f"
done
for d in db mini-services examples tests; do
  [ -d "$WS/$d" ] && rsync -a --delete --exclude='.git' "$WS/$d/" "$REPO_DIR/platform-infra/$d/"
done

# --- commit + push ---
git add -A
if git diff --cached --quiet; then
  echo ">> nothing changed; already in sync with GitHub."
else
  git -c user.name="Toluwerr" -c user.email="tolugameracc@gmail.com" commit -q -m "$MSG"
  git push -q origin main
  echo ">> pushed: $(git log --oneline -1)"
fi
