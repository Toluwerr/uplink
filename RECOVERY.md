# RECOVERY — after a sandbox reset

This playbook has been proven 4 times (Tasks 55, 56, 58 and the pre-history).
The sandbox gets recycled and `/home/z/my-project` resets to a scaffold; the live
deployment at https://t1jnh88qpc81-d.space-z.ai keeps running whatever was last
published. This repo exists so a reset costs a **clone**, not a rebuild.

## Step 0 — the only thing you must ask the user for

Nothing local survives a reset, including the GitHub token (it normally lives in
`Scripts-repo/.git/config`). Ask the user for a **GitHub token** once, then:

```bash
export GITHUB_TOKEN=<token from user>
```

Everything else you need is in the clone below. Do not ask for anything else.

## Step 1 — clone the backup

```bash
cd /home/z/my-project
git clone https://$GITHUB_TOKEN@github.com/Toluwerr/uplink.git uplink-repo
```

## Step 2 — restore the workspace

Run from the workspace root (adjust if the clone is elsewhere):

```bash
rsync -a uplink-repo/src/     src/
rsync -a uplink-repo/public/  public/
mkdir -p scripts && rsync -a uplink-repo/scripts/uplink_rebuild/ scripts/uplink_rebuild/
cp uplink-repo/worklog.md .
cp uplink-repo/package.json uplink-repo/bun.lock uplink-repo/next.config.ts \
   uplink-repo/tsconfig.json uplink-repo/tsconfig.check.json uplink-repo/tailwind.config.ts \
   uplink-repo/postcss.config.mjs uplink-repo/eslint.config.mjs uplink-repo/components.json .
mkdir -p prisma && cp uplink-repo/prisma/schema.prisma prisma/
```

The daemon repo: clone `https://$GITHUB_TOKEN@github.com/Toluwerr/Scripts-.git` into
`Scripts-repo` (it is public; the token is only needed for pushing changes).

## Step 2b — restore the Publish pipeline (platform infra)

The Publish button runs `/home/z/my-project/.zscripts/build.sh`. Sandbox resets wipe
it (Task 63: a publish failed exactly because of this). It is backed up in the repo
under `platform-infra/`:

```bash
mkdir -p .zscripts
rsync -a uplink-repo/platform-infra/zscripts/ .zscripts/
cp uplink-repo/platform-infra/Caddyfile uplink-repo/platform-infra/.env .
for d in db mini-services examples tests; do rsync -a uplink-repo/platform-infra/$d/ $d/; done
chmod +x .zscripts/*.sh
```

Then validate before telling the user to publish (use a UNIQUE id, and delete the
dryrun dirs after - a reused id double-copies and inflates the tar):

```bash
BUILD_ID=dryrun_taskN bash .zscripts/build.sh   # must end EXIT 0 with a ~23MB tar.gz
rm -rf /tmp/build_fullstack_dryrun_taskN*
```

Fallback if the repo copy is somehow missing too: the platform keeps a persistent
mirror of the workspace at `/tmp/my-project` (rsync-without-delete semantics, so it
retains files the resets erased) - copy `.zscripts/`, the root Caddy file, `db/`,
`mini-services/`, `examples/`, `tests/` from there.

## Step 3 — bring it up

```bash
bun install
bun run dev          # :3000; if the first compile deadlocks, kill and restart
```

## Step 4 — prove the restore

```bash
python3 scripts/uplink_rebuild/e2e_local.py     # must be 66/66 PASS
bunx tsc -p tsconfig.check.json --noEmit        # 0 errors
bun run lint                                    # 0 problems
```

Then browser-check the dashboard (session card, agent container, copy handoff).

## Step 5 — orient yourself

1. Read the **tail of `worklog.md`** — it is the task history and ends with
   "Next Task ID N". Continue numbering from there.
2. Read `README.md` for the architecture and route table.
3. The live deployment is the *published* build; the dev server is local only.
   If the live site is newer than this repo (someone published without syncing),
   fall back to the capture playbook in `scripts/uplink_rebuild/`
   (`capture_live.py` + friends) to diff against production.

## Step 6 — after every task, forever

```bash
bash scripts/uplink_rebuild/sync_github.sh "Task N: summary"
```

This mirrors `src/`, `public/`, `scripts/uplink_rebuild/`, `daemon/GameLink.lua`
(from `Scripts-repo`), configs and `worklog.md` into `uplink-repo/` and pushes.
Append a Task entry to `worklog.md` **before** syncing so the backup includes it.

## Facts that keep getting re-discovered (don't re-derive)

- Bridge master token default: in `src/lib/linkConfig.ts` (`glm-...`).
- Daemon auth uses the `x-link-token` **header** (GameLink.lua), not a body field.
- `Toluwerr/Scripts-` is **public** on purpose (executor loadstring URL);
  `Toluwerr/uplink` is **private** (contains the token + source).
- The dashboard polls every 1.2s; visitors get their own `v-` token via
  localStorage `uplink_visitor_token`.
- Roblox APIs: game names/covers resolve at the **universe** level
  (`games.roblox.com/v1/games?universeIds=`), place icons live at
  `thumbnails.roblox.com/v1/places/gameicons?...&size=512x512` (512 alone is invalid),
  root place of a universe is `apis.roblox.com/universes/v1/places/{id}/universe`.
- The default-tile cover for iconless private sub-places is **correct behavior**
  when the daemon reports no universeId — that was the "ugc"/placeholder bug,
  fixed universe-first in Task 57. Don't re-litigate it.
