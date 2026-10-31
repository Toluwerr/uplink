"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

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

type Tone = "green" | "muted" | "faint" | "red";

function toneText(tone: Tone): string {
  return tone === "green"
    ? "text-green"
    : tone === "red"
      ? "text-red"
      : tone === "muted"
        ? "text-muted"
        : "text-faint";
}

function toneBg(tone: Tone): string {
  return tone === "green"
    ? "bg-green"
    : tone === "red"
      ? "bg-red"
      : tone === "muted"
        ? "bg-muted"
        : "bg-faint";
}

function StatusDot({ tone, className }: { tone: Tone; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-[7px] shrink-0 rounded-full ${toneBg(tone)} ${className ?? ""}`}
    />
  );
}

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

function MarkPlaceholder() {
  return (
    <span
      aria-hidden="true"
      className="grid size-[26px] shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-[13px] font-semibold text-faint"
    >
      -
    </span>
  );
}

function Btn({
  variant = "outline",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "outline" | "solid" }) {
  const styles =
    variant === "solid"
      ? "bg-ink text-surface hover:bg-ink/85"
      : "border border-line bg-surface text-ink-soft hover:bg-surface-2 hover:text-ink";
  return (
    <button
      type="button"
      className={`rounded-[10px] px-3 py-1.5 text-[12.5px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:translate-y-[0.5px] ${styles} ${className ?? ""}`}
      {...rest}
    />
  );
}

function displayName(s: {
  gameName?: string | null;
  publicName?: string | null;
  placeName?: string | null;
}) {
  return s.gameName ?? s.publicName ?? s.placeName;
}

function GameCover({
  placeId,
  universeId,
  name,
  t,
  size = 42,
}: {
  placeId: number;
  universeId: number | null;
  name: string;
  t: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (!failed && placeId && t) {
    const u = universeId && universeId > 0 ? `&universeId=${universeId}` : "";
    return (
      <img
        src={`/api/assets/gamecover?t=${encodeURIComponent(t)}&placeId=${placeId}${u}`}
        alt={`${name} cover`}
        width={size}
        height={size}
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-[10px] border border-line object-cover"
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size, fontSize: Math.round(size * 0.32) }}
      className="grid shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 font-semibold text-faint"
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}

function AvatarImg({ player, t, size = 26 }: { player: string; t: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!failed && player && t) {
    return (
      <img
        src={`/api/assets/avatar?t=${encodeURIComponent(t)}&user=${encodeURIComponent(player)}`}
        alt={`${player} avatar`}
        width={size}
        height={size}
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full border border-line object-cover"
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      className="grid shrink-0 place-items-center rounded-full border border-line bg-surface-2 font-semibold text-faint"
    >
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

function Panel({
  title,
  count,
  right,
  children,
  className,
}: {
  title: string;
  count?: number;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 overflow-hidden rounded-[12px] border border-line-strong bg-surface shadow-card ${className ?? ""}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line-soft px-4 py-3 sm:px-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">{title}</h2>
        {typeof count === "number" ? (
          <span className="text-[11px] tabular-nums text-faint">{count}</span>
        ) : null}
        {right ? <div className="ml-auto flex min-w-0 items-center gap-2">{right}</div> : null}
      </div>
      {children}
    </section>
  );
}

function Connector() {
  return (
    <div aria-hidden="true" className="flex shrink-0 items-center justify-center">
      <svg width="26" height="12" viewBox="0 0 26 12" fill="none" className="hidden sm:block">
        <path
          d="M1.5 6 H19.5 M15.5 2.5 L21 6 L15.5 9.5"
          stroke="#c8c2ad"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <svg width="12" height="20" viewBox="0 0 12 20" fill="none" className="sm:hidden">
        <path
          d="M6 1.5 V14.5 M2.5 11 L6 16.5 L9.5 11"
          stroke="#c8c2ad"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function PipeTile({
  label,
  tone,
  mark,
  value,
  sub,
}: {
  label: string;
  tone: Tone;
  mark: ReactNode;
  value: string;
  sub: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px] border border-line bg-surface px-3.5 py-3 shadow-card">
      {mark}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <StatusDot tone={tone} />
          <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-muted">
            {label}
          </span>
        </div>
        <div className="mt-1 truncate text-[13.5px] font-medium text-ink">{value}</div>
        <div className="mt-0.5 truncate text-[11.5px] tabular-nums text-muted">{sub}</div>
      </div>
    </div>
  );
}

function ClientRow({ s, t }: { s: SessionRow; t: string }) {
  const facts = useMemo(() => sessionFacts(s), [s]);
  const name = displayName(s) ?? "unknown";
  return (
    <div className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5">
      <GameCover placeId={s.placeId} universeId={s.universeId} name={name} t={t} size={42} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 truncate text-[13.5px] font-medium text-ink">{s.player}</span>
          <span
            className={`ml-auto flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium tabular-nums ${
              s.online ? "text-green" : "text-muted"
            }`}
          >
            <StatusDot tone={s.online ? "green" : "muted"} className="size-[6px]" />
            {s.online ? `Live ${s.ageSec}s` : `Stale ${s.ageSec}s`}
          </span>
        </div>
        <div
          className="mt-0.5 truncate text-[12.5px] text-ink-soft"
          title={`${s.placeName} (place ${s.placeId})`}
        >
          {name}
        </div>
        <div className="mt-0.5 truncate text-[11.5px] tabular-nums text-muted">
          {[s.executor, ...facts].join(" / ")}
        </div>
      </div>
    </div>
  );
}

function FeedWindow({ lines, connected }: { lines: ActivityRow[]; connected: boolean }) {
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
      className="feed-window h-[220px] overflow-y-auto px-4 py-2 sm:px-5 lg:h-[320px]"
    >
      {!connected ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
          <RedX className="size-[46px]" />
          <span className="text-[14.5px] font-medium text-ink-soft">No agent connected</span>
          <span className="text-[12.5px] text-muted">
            An agent appears here the moment it connects with your token.
          </span>
        </div>
      ) : lines.length === 0 ? (
        <p className="px-1 py-10 text-center text-[13.5px] text-ink-soft">
          Waiting for the agent to act - every tool call shows up here live.
        </p>
      ) : (
        lines.map((e) => {
          const color =
            e.status === "ok" ? "text-green" : e.status === "error" ? "text-red" : "text-muted";
          const word = e.status === "running" ? "Running" : e.status === "ok" ? "ok" : e.status;
          return (
            <div
              key={e.id}
              className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 px-1 py-[3px]"
            >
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
              <span className={`shrink-0 text-[12.5px] font-medium ${color}`}>
                {word}
              </span>
              {typeof e.ms === "number" ? (
                <span className="shrink-0 text-[12px] tabular-nums text-faint">
                  {Math.round(e.ms)}ms
                </span>
              ) : null}
              <span className="ml-auto min-w-0 basis-full truncate font-mono text-[12px] text-muted sm:basis-auto">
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
  const [showSetup, setShowSetup] = useState(true);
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
        setShowSetup(false);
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
  const queued = typeof data?.queued === "number" ? data.queued : 0;

  const statusWord = data
    ? fetchOk
      ? primary
        ? primary.online
          ? `Live ${primary.ageSec}s`
          : `Stale ${primary.ageSec}s`
        : "No client"
      : "Offline"
    : "Connecting";
  const statusTone: Tone = data
    ? fetchOk
      ? primary
        ? primary.online
          ? "green"
          : "muted"
        : "faint"
      : "red"
    : "faint";

  const clientTone: Tone = primary ? (primary.online ? "green" : "muted") : "faint";
  const bridgeTone: Tone = data ? (fetchOk ? "green" : "red") : "faint";
  const agentTone: Tone = agent.connected ? "green" : "faint";

  const lastActivity = activity.length > 0 ? activity[activity.length - 1] : null;
  const lastActivityAge = lastActivity
    ? Math.max(0, Math.round((Date.now() - lastActivity.t) / 1000))
    : null;

  const footerFacts = [
    `${sessions.length} ${sessions.length === 1 ? "client" : "clients"}`,
    "28 tools",
    `${cmdCount} ${cmdCount === 1 ? "command" : "commands"}`,
    `${eventCount} ${eventCount === 1 ? "event" : "events"}`,
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <UplinkMark className="size-[22px]" />
            <span className="text-[15.5px] font-semibold tracking-[-0.01em] text-ink">Uplink</span>
            <span aria-hidden="true" className="hidden h-4 w-px bg-line sm:block" />
            <span className="hidden text-[12.5px] text-muted sm:block">
              Roblox executor bridge
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3.5">
            <span
              className={`flex items-center gap-1.5 text-[12.5px] font-medium tabular-nums ${toneText(statusTone)}`}
            >
              <StatusDot tone={statusTone} />
              {statusWord}
            </span>
            <Btn variant="solid" onClick={() => setShowSetup((v) => !v)}>
              Link executor
            </Btn>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="sr-only">Uplink - Roblox executor bridge</h1>

        <section aria-label="Bridge status">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch sm:gap-2.5">
            <PipeTile
              label="Game client"
              tone={clientTone}
              mark={
                primary ? (
                  <AvatarImg player={primary.player} t={token ?? ""} size={26} />
                ) : (
                  <MarkPlaceholder />
                )
              }
              value={primary ? primary.player : "No client"}
              sub={
                primary
                  ? primary.online
                    ? `Live ${primary.ageSec}s`
                    : `Stale ${primary.ageSec}s`
                  : "link an executor"
              }
            />
            <Connector />
            <PipeTile
              label="Bridge"
              tone={bridgeTone}
              mark={<UplinkMark className="size-[26px]" />}
              value={data ? (fetchOk ? "Online" : "Offline") : "Connecting"}
              sub={`28 tools${queued > 0 ? ` / ${queued} queued` : ""}`}
            />
            <Connector />
            <PipeTile
              label="AI agent"
              tone={agentTone}
              mark={
                agent.connected ? (
                  <AiMark ai={agent.ai} className="size-[26px]" />
                ) : (
                  <MarkPlaceholder />
                )
              }
              value={agent.connected ? (agent.label ?? "Agent") : "No agent"}
              sub={agent.connected ? `connected ${agent.sinceSec}s` : "waiting for connect"}
            />
          </div>
        </section>

        {showSetup ? (
          <Panel
            title="Executor setup"
            right={
              <>
                <Btn onClick={() => void copy(snippet, setCopiedSnippet)}>
                  {copiedSnippet ? "Copied" : "Copy"}
                </Btn>
                <Btn onClick={() => setShowSetup(false)}>Hide</Btn>
              </>
            }
          >
            <div className="px-4 py-4 sm:px-5">
              <p className="text-[13px] text-ink-soft">
                Run this once in your Roblox executor - it links the game client to this bridge,
                survives teleports and reconnects on its own.
              </p>
              <pre className="mt-3 overflow-x-auto whitespace-pre rounded-[8px] border border-line bg-surface-2 px-3.5 py-3 font-mono text-[12px] leading-[1.7] text-ink">
                {snippet}
              </pre>
              <p className="mt-2.5 text-[12px] text-faint">
                Your link is private - only this browser and the snippet can reach it.
              </p>
            </div>
          </Panel>
        ) : null}

        <div className="grid items-start gap-4 lg:grid-cols-12">
          <Panel
            title="Live feed"
            className="lg:col-span-7"
            right={
              agent.connected ? (
                <>
                  <AiMark ai={agent.ai} className="size-[20px]" />
                  <span className="min-w-0 max-w-[140px] truncate text-[13px] font-semibold text-ink">
                    {agent.label ?? "Agent"}
                  </span>
                  {agent.model ? (
                    <span className="hidden min-w-0 max-w-[160px] truncate font-mono text-[11.5px] text-muted md:inline">
                      {agent.model}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-[12px] font-medium tabular-nums text-green">
                    Connected{agent.sinceSec ? ` ${agent.sinceSec}s` : ""}
                  </span>
                </>
              ) : (
                <span className="text-[12px] font-medium text-muted">Not connected</span>
              )
            }
          >
            <FeedWindow lines={activity} connected={agent.connected} />
            <div className="flex items-center justify-between gap-3 border-t border-line-soft px-4 py-2.5 sm:px-5">
              <span className="text-[12px] tabular-nums text-faint">
                {cmdCount} {cmdCount === 1 ? "command" : "commands"} / {eventCount}{" "}
                {eventCount === 1 ? "event" : "events"}
              </span>
              <span className="shrink-0 text-[12px] tabular-nums text-faint">
                {lastActivityAge !== null ? `last activity ${lastActivityAge}s ago` : "no activity yet"}
              </span>
            </div>
          </Panel>

          <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
            <Panel title="Clients" count={sessions.length}>
              {sessions.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-5 py-9 text-center">
                  <span className="text-[14.5px] font-medium text-ink-soft">No clients linked</span>
                  <span className="max-w-[260px] text-[12.5px] text-muted">
                    Run the executor setup to link your first game client.
                  </span>
                  <Btn className="mt-1.5" onClick={() => setShowSetup(true)}>
                    Open setup
                  </Btn>
                </div>
              ) : (
                <div className="thin-scroll max-h-[440px] divide-y divide-line-soft overflow-y-auto">
                  {sessions.map((s) => (
                    <ClientRow key={s.sid} s={s} t={token ?? ""} />
                  ))}
                </div>
              )}
            </Panel>

            <Panel
              title="Agent handoff"
              right={
                <Btn onClick={() => void copy(handoff, setCopiedHandoff)}>
                  {copiedHandoff ? "Copied" : "Copy handoff"}
                </Btn>
              }
            >
              <div className="px-4 py-4 sm:px-5">
                <p className="text-[13px] text-ink-soft">
                  Paste this into a fresh AI chat - the agent connects, reads the brief and starts
                  working your live session.
                </p>
                <pre className="mt-3 max-h-[240px] overflow-y-auto whitespace-pre-wrap rounded-[8px] border border-line bg-surface-2 px-3.5 py-3 font-mono text-[11.5px] leading-[1.65] text-ink [overflow-wrap:anywhere]">
                  {handoff}
                </pre>
                <p className="mt-2.5 text-[12px] text-faint">
                  It embeds your private token - only your sessions are reachable through it.
                </p>
              </div>
            </Panel>
          </div>
        </div>
      </main>

      <footer className="mt-auto border-t border-line bg-surface">
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <span className="truncate text-[12.5px] tabular-nums text-faint">
            {footerFacts.join(" / ")}
          </span>
          <span className="shrink-0 text-[12.5px] text-faint">1.2s poll / agent activity</span>
        </div>
      </footer>
    </div>
  );
}
