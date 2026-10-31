"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type SessionRow = {
  sid: string;
  player: string;
  placeId: number;
  universeId: number | null;
  placeName: string;
  publicName: string | null;
  gameName: string | null;
  executor: string;
  online: boolean;
  ageSec: number;
  mine: boolean;
  lastSeen: number;
  startedAt: number;
  lastState: Record<string, unknown> | null;
};

type ActivityRow = {
  id: string;
  kind: string;
  label: string;
  status: string;
  ms?: number;
  detail: string;
  t: number;
};

type StateData = {
  sessions?: SessionRow[];
  cmds?: unknown[];
  events?: unknown[];
  queued?: number;
  agent?: {
    connected: boolean;
    ai: string | null;
    label: string | null;
    model: string | null;
    sinceSec: number;
  };
  activity?: ActivityRow[];
};

const AI_LABELS: Record<string, string> = {
  claude: "Claude",
  openai: "OpenAI",
  gemini: "Gemini",
  glm: "GLM",
  grok: "Grok",
  deepseek: "DeepSeek",
  qwen: "Qwen",
  kimi: "Kimi",
  mistral: "Mistral",
  cursor: "Cursor",
  copilot: "Copilot",
  windsurf: "Windsurf",
  aider: "Aider",
  generic: "Agent",
};

const AI_LOGOS: Record<string, string> = {
  claude: "/ai-logos/claude.png",
  openai: "/ai-logos/openai.png",
  gemini: "/ai-logos/gemini.png",
  glm: "/ai-logos/glm.png",
  grok: "/ai-logos/grok.png",
  deepseek: "/ai-logos/deepseek.png",
  qwen: "/ai-logos/qwen.png",
  kimi: "/ai-logos/kimi.png",
  mistral: "/ai-logos/mistral.png",
  cursor: "/ai-logos/cursor.png",
  copilot: "/ai-logos/copilot.png",
  windsurf: "/ai-logos/windsurf.png",
  aider: "/ai-logos/aider.png",
};

function RedX({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 44 44" fill="none" className={className} aria-hidden="true">
      <circle cx="22" cy="22" r="18.5" stroke="#b3403a" strokeWidth="2.6" />
      <path
        d="M15.6 15.6 L28.4 28.4 M28.4 15.6 L15.6 28.4"
        stroke="#b3403a"
        strokeWidth="3.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function UplinkMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 30" className={className} aria-hidden="true">
      <rect x="1" y="1" width="28" height="28" rx="7" fill="#161616" />
      <path
        d="M9.2 15.3 L15 9.5 L20.8 15.3"
        stroke="#f5f4ef"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M9.2 20.7 L15 14.9 L20.8 20.7"
        stroke="#f5f4ef"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        opacity="0.45"
      />
    </svg>
  );
}

function LetterMark({ label, className }: { label: string; className?: string }) {
  return (
    <span
      className={`grid place-items-center rounded-[7px] bg-ink text-[0.62em] font-bold text-surface ${className ?? ""}`}
    >
      {label.slice(0, 1).toUpperCase()}
    </span>
  );
}

function AiMark({ ai, className }: { ai: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const key = ai && ai in AI_LABELS ? ai : "generic";
  const src = AI_LOGOS[key];
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        className={className}
        onError={() => setFailed(true)}
        style={{ objectFit: "contain" }}
      />
    );
  }
  if (key === "generic") return <UplinkMark className={className} />;
  return <LetterMark label={AI_LABELS[key]} className={className} />;
}

function displayName(s: { gameName?: string | null; publicName?: string | null; placeName?: string | null }) {
  return s.gameName ?? s.publicName ?? s.placeName;
}

function GameCover({
  placeId,
  universeId,
  name,
  t,
}: {
  placeId: number;
  universeId: number | null;
  name: string;
  t: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!failed && placeId && t) {
    const u = universeId && universeId > 0 ? `&universeId=${universeId}` : "";
    return (
      <img
        src={`/api/assets/gamecover?t=${encodeURIComponent(t)}&placeId=${placeId}${u}`}
        alt=""
        width={88}
        height={88}
        onError={() => setFailed(true)}
        className="size-[88px] shrink-0 rounded-[10px] border border-line object-cover"
      />
    );
  }
  return (
    <div className="grid size-[88px] shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-[26px] font-semibold text-faint">
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}

function AvatarImg({ player, t }: { player: string; t: string }) {
  const [failed, setFailed] = useState(false);
  if (!failed && player && t) {
    return (
      <img
        src={`/api/assets/avatar?t=${encodeURIComponent(t)}&user=${encodeURIComponent(player)}`}
        alt=""
        width={44}
        height={44}
        onError={() => setFailed(true)}
        className="size-11 shrink-0 rounded-full border border-line object-cover"
      />
    );
  }
  return (
    <div className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-[15px] font-semibold text-faint">
      {player.slice(0, 1).toUpperCase()}
    </div>
  );
}

function sessionFacts(s: SessionRow): string[] {
  const t = s.lastState ?? {};
  const out: string[] = [];
  const players = Number(t.players);
  if (Number.isFinite(players)) out.push(`${players} players`);
  const health = Number(t.health);
  if (Number.isFinite(health)) out.push(`${Math.round(health)} hp`);
  const position = t.position;
  if (typeof position === "string" && position.length > 0) {
    const xyz = position
      .split(",")
      .map((p) => Number(p.trim()))
      .filter((n) => Number.isFinite(n));
    if (xyz.length >= 3) out.push(`${xyz.map((n) => Math.round(10 * n) / 10).join(", ")}`);
  }
  const team = t.team;
  if (typeof team === "string" && team !== "none" && team.length > 0) out.push(team);
  if (s.startedAt > 0) {
    const up = Math.max(0, Math.round((Date.now() - s.startedAt) / 1000));
    out.push(`${Math.floor(up / 60)}m ${up % 60}s`);
  }
  return out;
}

function SessionCard({ s, t }: { s: SessionRow; t: string }) {
  const facts = useMemo(() => sessionFacts(s), [s]);
  const name = displayName(s) ?? "unknown";
  return (
    <div className="flex items-center gap-3.5 rounded-[10px] border border-line bg-surface-2 px-3.5 py-3">
      <GameCover placeId={s.placeId} universeId={s.universeId} name={name} t={t} />
      <AvatarImg player={s.player} t={t} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[14px] font-medium text-ink">{s.player}</span>
          <span
            className={`ml-auto shrink-0 text-[12.5px] font-medium tabular-nums ${
              s.online ? "text-green" : "text-muted"
            }`}
          >
            {s.online ? `Live ${s.ageSec}s` : `Stale ${s.ageSec}s`}
          </span>
        </div>
        <div
          className="mt-0.5 truncate text-[13px] text-ink-soft"
          title={name !== s.placeName ? s.placeName : undefined}
        >
          {name}
          {s.placeId > 0 ? ` (${s.placeId})` : ""} / {s.executor}
        </div>
        <div className="mt-1 truncate text-[12.5px] tabular-nums text-muted">
          {facts.join("  /  ")}
        </div>
      </div>
    </div>
  );
}

function clampDetail(e: unknown, max = 200): string {
  let s: string | undefined;
  try {
    s = typeof e === "string" ? e : JSON.stringify(e);
  } catch {
    s = String(e);
  }
  if (s === undefined) s = "null";
  s = s.replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max) + " ..." : s;
}

function LineWindow({ lines }: { lines: ActivityRow[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines]);
  return (
    <div
      ref={ref}
      onScroll={() => {
        const el = ref.current;
        if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
      className="line-window h-[92px] overflow-y-auto rounded-[10px] border border-line bg-surface-2 px-3.5 py-1.5"
    >
      {lines.length === 0 ? (
        <p className="px-1 py-6 text-center text-[13.5px] text-ink-soft">
          Waiting for the agent to act - every tool call shows up here live.
        </p>
      ) : (
        lines.map((e) => {
          const color =
            e.status === "ok" ? "text-green" : e.status === "error" ? "text-red" : "text-muted";
          const word = e.status === "running" ? "Running" : e.status === "ok" ? "ok" : e.status;
          return (
            <div key={e.id} className="flex items-baseline gap-2.5 px-1 py-[3px]">
              <span className="shrink-0 text-[12px] tabular-nums text-faint">
                {new Date(e.t).toLocaleTimeString([], { hour12: false })}
              </span>
              <span
                className={`shrink-0 text-[13px] font-medium ${
                  e.kind === "connect" ? "text-ink" : "text-ink-soft"
                }`}
              >
                {e.label}
              </span>
              <span className={`shrink-0 text-[12.5px] font-medium ${color}`}>{word}</span>
              {typeof e.ms === "number" ? (
                <span className="shrink-0 text-[12px] tabular-nums text-faint">
                  {Math.round(e.ms)}ms
                </span>
              ) : null}
              <span className="ml-auto truncate font-mono text-[12px] text-muted">
                {e.detail ? clampDetail(e.detail, 120) : ""}
              </span>
            </div>
          );
        })
      )}
    </div>
  );
}

export default function Page() {
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<StateData | null>(null);
  const [fetchOk, setFetchOk] = useState(false);
  const [showConnect, setShowConnect] = useState(true);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedHandoff, setCopiedHandoff] = useState(false);
  const sawSession = useRef(false);

  useEffect(() => {
    queueMicrotask(() => {
      let t = localStorage.getItem("uplink_visitor_token");
      if (!t) {
        const id =
          typeof crypto === "object" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
        t = `v-${id}`;
        localStorage.setItem("uplink_visitor_token", t);
      }
      let lt = localStorage.getItem("uplink_token");
      if (!lt) {
        lt = t;
        localStorage.setItem("uplink_token", lt);
      }
      setToken(lt);
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/state?t=${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setFetchOk(false);
        return;
      }
      const json = (await res.json()) as StateData;
      setData(json);
      setFetchOk(true);
      if ((json.sessions?.length ?? 0) > 0 && !sawSession.current) {
        sawSession.current = true;
        setShowConnect(false);
      }
    } catch {
      setFetchOk(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const tick = () => void refresh();
    queueMicrotask(tick);
    const id = setInterval(tick, 1200);
    return () => clearInterval(id);
  }, [refresh, token]);

  const [origin, setOrigin] = useState("");
  useEffect(() => {
    queueMicrotask(() => setOrigin(window.location.origin));
  }, []);

  const bridgeUrl = useMemo(
    () =>
      (
        process.env.NEXT_PUBLIC_UPLINK_BRIDGE_URL ||
        process.env.NEXT_PUBLIC_VERCEL_URL ||
        origin ||
        "https://t1jnh88qpc81-d.space-z.ai"
      ).replace(/\/+$/, ""),
    [origin],
  );

  const snippet = token
    ? `getgenv().GameLinkBase = "${bridgeUrl}"
getgenv().GameLinkToken = "${token}"
loadstring(game:HttpGet("https://raw.githubusercontent.com/Toluwerr/Scripts-/main/GameLink.lua"))()`
    : "";

  const handoff = token
    ? `Connect to my Uplink bridge - it links my Roblox game client (executor daemon) to the web so you can inspect and drive my live session.
1. Connect first - the server detects which AI you are from your User-Agent, no naming needed. Optionally report your model. This flips my dashboard to Connected and I see what you do live:
   curl -s -X POST "${bridgeUrl}/api/agent/connect?t=${token}" -H "content-type: application/json" -d '{"model":"your model id, optional"}'
2. Fetch the brief - it describes everything (auth, endpoints, all 28 tools, my live session state):
   ${bridgeUrl}/api/link/brief?t=${token}
3. Auth: pass the token as ?t=${token} (or x-link-token header) on every request.
4. Check my sessions:  curl -s "${bridgeUrl}/api/admin/state?t=${token}"
5. Run a tool (blocks up to 25s for my game client to answer):
   curl -s -X POST "${bridgeUrl}/api/admin/tools?t=${token}" -H "content-type: application/json" -d '{"name":"get-players"}'
This token is scoped to my sessions only - you cannot see or touch anyone else's.
Start now: connect, fetch the brief, list my sessions and tell me what you see.`
    : "";

  const copy = async (text: string, setFlag: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      window.setTimeout(() => setFlag(false), 1500);
    } catch {
      setFlag(false);
    }
  };

  const sessions = useMemo(
    () =>
      [...(data?.sessions ?? [])].sort((a, b) =>
        a.mine === b.mine ? (b.lastSeen ?? 0) - (a.lastSeen ?? 0) : a.mine ? -1 : 1,
      ),
    [data],
  );
  const primary = sessions.find((s) => s.online) ?? sessions[0];
  const statusWord = data
    ? fetchOk
      ? primary
        ? primary.online
          ? `Live ${primary.ageSec}s`
          : `Stale ${primary.ageSec}s`
        : "No session"
      : "Offline"
    : "Syncing";
  const statusColor = data
    ? fetchOk
      ? primary?.online
        ? "text-green"
        : "text-muted"
      : "text-red"
    : "text-faint";
  const agent = data?.agent ?? {
    connected: false,
    ai: null,
    label: null,
    model: null,
    sinceSec: 0,
  };
  const activity = [...(data?.activity ?? [])];
  const cmdCount = data?.cmds?.length ?? 0;
  const eventCount = data?.events?.length ?? 0;
  const footerFacts = [
    `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`,
    "28 tools",
    `${cmdCount} ${cmdCount === 1 ? "command" : "commands"}`,
    `${eventCount} ${eventCount === 1 ? "event" : "events"}`,
  ];

  return (
    <div className="flex min-h-screen justify-center px-5 py-9 sm:py-12">
      <main className="flex w-full max-w-[840px] flex-col rounded-[12px] border-[1.5px] border-line-strong bg-surface shadow-card">
        <header className="flex items-center justify-between gap-4 border-b border-line-soft px-6 py-4">
          <span className="flex items-center gap-2.5">
            <UplinkMark className="size-[20px]" />
            <span className="text-[15px] font-semibold tracking-[-0.01em]">Uplink</span>
            <span className="hidden text-[12.5px] text-muted sm:inline">
              live Roblox executor bridge
            </span>
          </span>
          <div className="flex items-center gap-4">
            {typeof data?.queued === "number" && data.queued > 0 ? (
              <span className="hidden text-[12.5px] tabular-nums text-faint sm:inline">
                {data.queued} queued
              </span>
            ) : null}
            <span className={`text-[12.5px] font-medium tabular-nums ${statusColor}`}>
              {statusWord}
            </span>
            <button
              type="button"
              onClick={() => setShowConnect((v) => !v)}
              className="rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]"
            >
              Connect
            </button>
          </div>
        </header>

        {showConnect ? (
          <section className="border-b border-line-soft px-6 py-5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-ink-soft">Run this in your executor</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copy(snippet, setCopiedSnippet)}
                  className="rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]"
                >
                  {copiedSnippet ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowConnect(false)}
                  className="rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]"
                >
                  Hide
                </button>
              </div>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-[10px] border border-line bg-surface-2 px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] text-ink">
              {snippet}
            </pre>
            <p className="mt-2.5 text-[12.5px] text-faint">
              Your session is private - only this browser and the snippet above can see it.
            </p>
          </section>
        ) : null}

        <section className="border-b border-line-soft">
          <div className="flex items-baseline gap-2 px-6 pb-1 pt-4">
            <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">
              Sessions
            </span>
            <span className="text-[11px] tabular-nums text-faint">{sessions.length}</span>
          </div>
          <div className="flex flex-col gap-2 px-4 pb-4 pt-2 sm:px-5">
            {sessions.length === 0 ? (
              <p className="py-8 text-center text-[14.5px] text-ink-soft">
                No session yet - run the snippet above.
              </p>
            ) : (
              sessions.map((s) => <SessionCard key={s.sid} s={s} t={token ?? ""} />)
            )}
          </div>
        </section>

        <section className="border-b border-line-soft">
          <div className="flex items-baseline gap-2 px-6 pb-1 pt-4">
            <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">
              Agent
            </span>
            <span
              className={`ml-auto text-[12.5px] font-medium ${
                agent.connected ? "text-green" : "text-muted"
              }`}
            >
              {agent.connected
                ? `Connected${agent.sinceSec ? ` ${agent.sinceSec}s` : ""}`
                : "Not connected"}
            </span>
          </div>
          <div className="px-4 pb-4 pt-2 sm:px-5">
            {agent.connected ? (
              <div className="flex items-start gap-4 rounded-[10px] border border-line bg-surface-2 p-3.5">
                <div className="flex w-[132px] shrink-0 flex-col items-start gap-1.5">
                  <AiMark ai={agent.ai} className="size-[26px]" />
                  <span className="text-[13.5px] font-semibold leading-tight text-ink">
                    {agent.label ?? "Agent"}
                  </span>
                  {agent.model ? (
                    <span className="w-full truncate font-mono text-[11.5px] text-muted">
                      {agent.model}
                    </span>
                  ) : null}
                  <span className="text-[11.5px] tabular-nums text-faint">
                    detected automatically
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <LineWindow lines={activity} />
                </div>
              </div>
            ) : (
              <div className="flex h-[148px] flex-col items-center justify-center gap-3 rounded-[10px] border border-line bg-surface-2">
                <RedX className="size-[46px]" />
                <span className="text-[14.5px] font-medium text-ink-soft">
                  No agent connected
                </span>
              </div>
            )}
          </div>
        </section>

        <section className="border-b border-line-soft px-6 py-5">
          <div className="flex items-baseline gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">
              Handoff
            </span>
          </div>
          <p className="mt-2 text-[13px] text-ink-soft">
            Starting a new chat? This is the handoff - paste it so a fresh agent can connect to
            your sessions. It connects first, then works.
          </p>
          <pre className="mt-3 max-h-[280px] overflow-x-auto overflow-y-auto whitespace-pre rounded-[10px] border border-line bg-surface-2 px-4 py-3.5 font-mono text-[12px] leading-[1.7] text-ink">
            {handoff}
          </pre>
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <span className="text-[12.5px] text-faint">
              It embeds your private token - only your sessions are reachable through it.
            </span>
            <button
              type="button"
              onClick={() => void copy(handoff, setCopiedHandoff)}
              className="shrink-0 rounded-[10px] border border-line px-3 py-1.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink active:translate-y-[0.5px]"
            >
              {copiedHandoff ? "Copied" : "Copy handoff"}
            </button>
          </div>
        </section>

        <footer className="mt-auto flex items-center justify-between gap-3 border-t border-line-soft px-6 py-3.5">
          <span className="text-[12.5px] tabular-nums text-faint">{footerFacts.join(" / ")}</span>
          <span className="shrink-0 text-[12.5px] text-faint">1s poll / agent activity</span>
        </footer>
      </main>
    </div>
  );
}
