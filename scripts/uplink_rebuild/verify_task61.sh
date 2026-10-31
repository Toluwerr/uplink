#!/usr/bin/env bash
# Task 61 browser verification: dot-free, dash-free, polished dashboard.
set -uo pipefail
cd /home/z/my-project

TOKEN=v-redesign-check-01
agent-browser set viewport 1280 800 > /dev/null
agent-browser open http://localhost:3000 > /dev/null
agent-browser eval "localStorage.setItem('uplink_visitor_token','$TOKEN');localStorage.setItem('uplink_token','$TOKEN');'set'" > /dev/null
agent-browser reload > /dev/null

python3 scripts/uplink_rebuild/seed_redesign.py > /tmp/t61_seed.log 2>&1 &
SEED_PID=$!
for i in $(seq 1 40); do grep -q "seeded OK" /tmp/t61_seed.log 2>/dev/null && break; sleep 1; done
grep -q "seeded OK" /tmp/t61_seed.log || { echo "SEED FAILED"; cat /tmp/t61_seed.log; exit 1; }
echo "seed ready"

echo "=== 1. desktop live state ==="
agent-browser reload > /dev/null
agent-browser wait 2600
agent-browser screenshot /tmp/t61_desktop.png
agent-browser eval 'JSON.stringify({
  status: document.querySelector("header span[class*=tabular]").textContent.trim(),
  tiles: [...document.querySelectorAll("[aria-label=\"Bridge status\"] .truncate")].map(e => e.textContent.trim()),
  statusDots: [...document.querySelectorAll("span")].filter(e => /rounded-full/.test(e.className) && /(^|\s)bg-(green|red|muted|faint)(\s|$)/.test(e.className)).length,
  dashSeparators: document.body.textContent.includes(" - "),
  bareDashNodes: [...document.querySelectorAll("span,div,p")].some(e => e.childElementCount === 0 && e.textContent.trim() === "-"),
  liveWord: document.body.textContent.includes("Live "),
  errorRow: document.body.textContent.includes("error"),
  feedRows: document.querySelectorAll(".feed-window > div").length,
  monoTime: [...document.querySelectorAll(".feed-window span")].length > 0 && document.querySelectorAll(".feed-window span")[0].className.includes("font-mono"),
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
})'

echo ""
echo "=== 2. console errors ==="
agent-browser errors

echo ""
echo "=== 3. setup toggle ==="
agent-browser find text "Link executor" click
agent-browser wait 400
agent-browser eval 'document.body.textContent.includes("Executor setup") && document.body.textContent.includes("getgenv().GameLinkBase")'
agent-browser find text "Hide" click
agent-browser wait 300
agent-browser eval '!document.body.textContent.includes("Run this once in your Roblox executor")'

echo ""
echo "=== 4. copy handoff ==="
agent-browser find text "Copy handoff" click
agent-browser wait 300
agent-browser eval 'document.body.textContent.includes("Copied")'

echo ""
echo "=== 5. mobile 390 ==="
agent-browser set viewport 390 844
agent-browser wait 900
agent-browser screenshot /tmp/t61_mobile.png
agent-browser eval 'JSON.stringify({
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  tilesStacked: getComputedStyle(document.querySelector("[aria-label=\"Bridge status\"] > div")).flexDirection,
  dashSeparators: document.body.textContent.includes(" - ")
})'

echo ""
echo "=== 6. empty state (fresh visitor) ==="
agent-browser set viewport 1280 800
agent-browser eval 'localStorage.clear(); "cleared"' > /dev/null
agent-browser reload > /dev/null
agent-browser wait 2600
agent-browser screenshot /tmp/t61_empty.png
agent-browser eval 'JSON.stringify({
  status: document.querySelector("header span[class*=tabular]").textContent.trim(),
  tiles: [...document.querySelectorAll("[aria-label=\"Bridge status\"] .truncate")].map(e => e.textContent.trim()),
  notLinked: document.body.textContent.includes("Not linked yet"),
  waitingToConnect: document.body.textContent.includes("Waiting to connect"),
  noClients: document.body.textContent.includes("No clients linked"),
  noAgent: document.body.textContent.includes("No agent connected"),
  redXPresent: !!document.querySelector(".feed-window svg circle"),
  setupOpen: document.body.textContent.includes("Executor setup"),
  statusDots: [...document.querySelectorAll("span")].filter(e => /rounded-full/.test(e.className) && /(^|\s)bg-(green|red|muted|faint)(\s|$)/.test(e.className)).length,
  dashSeparators: document.body.textContent.includes(" - "),
  footerAtDocEnd: Math.abs(document.documentElement.scrollHeight - document.querySelector("footer").getBoundingClientRect().bottom) < 2
})'

echo ""
echo "=== final console errors ==="
agent-browser errors
kill $SEED_PID 2>/dev/null
echo "DONE"
