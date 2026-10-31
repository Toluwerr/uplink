// Uplink bridge configuration - single source of truth for constants and copy.

export const LINK_TOKEN =
  process.env.UPLINK_LINK_TOKEN || "glm-96fa14df95a351a2176d890d";

export const DAEMON_SOURCE =
  "https://raw.githubusercontent.com/Toluwerr/Scripts-/main/GameLink.lua";

export const LIVE_FALLBACK_URL = "https://t1jnh88qpc81-d.space-z.ai";

// timing constants (ms / seconds)
export const AGENT_TTL_MS = 120_000; // agent counts as connected for 2 minutes
export const ONLINE_SEC = 10; // session shows Live when seen within 10s
export const STALE_REMOVE_SEC = 150; // session garbage-collected after 150s silent
export const WAIT_MS = 25_000; // tool call blocks up to 25s for the client
// FIX (drop bug): a client that polled or beat within this window still counts
// as reachable for tool enqueue, even if the 10s Live flag flickered.
export const ENQUEUE_WINDOW_SEC = 60;
export const MAX_ACTIVITY = 80;
export const MAX_CMDS = 100;
export const MAX_EVENTS = 20;
export const MAX_TRAFFIC = 50;

export const SYSTEM_TEXT =
  'Uplink: a real-time bridge between Roblox executors and this server, multi-user, agent-first. Your token is scoped to one user\'s private namespace: you only see the sessions their executor created, and tool calls only ever reach their clients. Nobody else\'s is visible through this token. Call /api/agent/connect first - it flips the user\'s dashboard to Connected (it detects which AI you are from your User-Agent; you may pass {"model":"..."} to say which model you run) and every tool call you make shows up there live.';

export function quickstartText(origin: string, token: string): string[] {
  return [
    `1. connect:     curl -s -X POST "${origin}/api/agent/connect?t=${token}" -H "content-type: application/json" -d '{"model":"your model id"}'  (the site detects which AI you are automatically and shows you as Connected while you work)`,
    `2. brief:       you are reading it. auth: pass the token as ?t=${token} or header x-link-token: ${token}`,
    `3. state:       curl -s "${origin}/api/admin/state?t=${token}"`,
    `4. tool list:   curl -s "${origin}/api/admin/tools?t=${token}"  (params + descriptions)`,
    `5. run a tool:  curl -s -X POST "${origin}/api/admin/tools?t=${token}" -H "content-type: application/json" -d '{"name":"get-players","args":{}}'`,
    `6. client tools enqueue to the caller's online session (or the session given in body sid, master scope only) and the call blocks up to 25s, then returns {ok, value, error, roundTripMs}. 409 = no client connected. while you are connected the user watches what you are doing in real time on the dashboard.`,
    `7. if no session is online, give the user the executor snippet below and poll state until it connects.`,
  ];
}

export function executorSnippet(origin: string, token: string): string {
  return `getgenv().GameLinkBase = "${origin}"\ngetgenv().GameLinkToken = "${token}"\nloadstring(game:HttpGet("${DAEMON_SOURCE}"))()`;
}

export const DAEMON_NOTE =
  "the user must run this in their executor (their private token embedded); the session appears in state within ~2s. the lua has no built-in token.";
