#!/usr/bin/env bash
# One-shot browser verification of the redesigned dashboard (runs beater in-process).
set -uo pipefail
cd /home/z/my-project

python3 scripts/uplink_rebuild/beat.py 120 > /tmp/beat.log 2>&1 &
BEAT_PID=$!
sleep 3

echo "=== 1. desktop live state ==="
agent-browser reload > /dev/null
agent-browser wait 2600
agent-browser screenshot /tmp/redesign_live.png
agent-browser eval 'JSON.stringify({
  status: document.querySelector("header span[class*=tabular]").textContent.trim(),
  clientTile: [...document.querySelectorAll("[aria-label=\"Bridge status\"] .truncate.font-medium")].map(e=>e.textContent.trim()),
  agentTileSub: [...document.querySelectorAll("[aria-label=\"Bridge status\"]")][0].textContent.includes("connected"),
  feedHeader: [...document.querySelectorAll("h2")].map(h=>h.textContent.trim()),
  live: document.body.textContent.includes("Live "),
  feedRows: document.querySelectorAll(".feed-window > div").length,
  redX: document.querySelectorAll("svg circle").length,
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
agent-browser screenshot /tmp/redesign_mobile.png
agent-browser eval 'JSON.stringify({
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  tilesStacked: getComputedStyle(document.querySelector("[aria-label=\"Bridge status\"] > div")).flexDirection,
  footerVisible: document.querySelector("footer").getBoundingClientRect().top < 844
})'

echo ""
echo "=== 6. empty state (fresh visitor) ==="
agent-browser set viewport 1280 800
agent-browser eval 'localStorage.clear(); "cleared"'
agent-browser reload > /dev/null
agent-browser wait 2600
agent-browser screenshot /tmp/redesign_empty.png
agent-browser eval 'JSON.stringify({
  status: document.querySelector("header span[class*=tabular]").textContent.trim(),
  noClients: document.body.textContent.includes("No clients linked"),
  noAgent: document.body.textContent.includes("No agent connected"),
  redXPresent: !!document.querySelector(".feed-window svg circle"),
  setupOpen: document.body.textContent.includes("Executor setup"),
  footerAtBottom: document.querySelector("footer").getBoundingClientRect().top <= 800
})'

echo ""
echo "=== console errors final ==="
agent-browser errors
kill $BEAT_PID 2>/dev/null
echo "DONE"
