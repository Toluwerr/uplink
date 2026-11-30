#!/bin/bash
# One-shot migration: deploy Uplink v3 (repo @ 93c6ca6) verbatim at project root.
# Repo fidelity rule: app/, components/, lib/, public/, scripts/, package.json,
# tsconfig.json, next.config.ts are copied BYTE-EXACT from the user's repo.
# Only obsolete v2 sandbox artifacts are removed. .env (secrets) and db/ (workspace
# token persistence) are preserved.
set -euo pipefail
cd /home/z/my-project
SRC=/tmp/uplink-latest

echo "=== 1. Remove obsolete v2 sandbox artifacts ==="
rm -rf src .next next-env.d.ts tsconfig.tsbuildinfo bun.lock prisma
rm -f postcss.config.mjs tailwind.config.ts components.json eslint.config.mjs dev.log
rm -f public/logo.svg public/robots.txt
rm -f scripts/port-uplink.sh scripts/verify-preview.sh scripts/verify-deploy.sh \
      scripts/start-and-verify.sh scripts/initialize-db.mjs scripts/test-bridge.mjs

echo "=== 2. Copy Uplink v3 files verbatim ==="
rm -rf app lib components
cp -r "$SRC/app" .
mkdir -p components
cp "$SRC/components/dashboard.tsx" components/dashboard.tsx
cp -r "$SRC/lib" .
cp "$SRC/public/client.lua" "$SRC/public/favicon.svg" public/
cp "$SRC/scripts/dev.mjs" "$SRC/scripts/initialize-db.mjs" "$SRC/scripts/package-standalone.mjs" \
   "$SRC/scripts/test-bridge.mjs" "$SRC/scripts/test-standalone.mjs" scripts/
cp "$SRC/package.json" "$SRC/package-lock.json" "$SRC/tsconfig.json" "$SRC/next.config.ts" .
cp "$SRC/README.md" "$SRC/HANDOFF.md" "$SRC/AGENTS.md" "$SRC/CLAUDE.md" "$SRC/.env.example" .

echo "=== 3. Resulting app tree ==="
find app components lib public scripts -type f | sort
echo "--- root ---"
ls -A | sort
echo "=== PORT DONE ==="
