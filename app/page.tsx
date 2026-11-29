"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  ChevronsUp,
  LayoutDashboard,
  Terminal,
  Boxes,
  History,
  Settings,
  Plug,
  Plus,
  Copy,
  Check,
  X,
  Search,
  Play,
  Code2,
  SlidersHorizontal,
  Users,
  Radio,
  Monitor,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Download,
  Pause,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Shield,
  Command,
  PanelLeft,
  Eye,
  EyeOff,
  Activity,
  WifiOff,
  Square,
  FileCode2,
  Gamepad2,
  Link2,
  Unplug,
  Zap,
  Sun,
  Moon,
  Keyboard,
  Volume2,
  Box,
  Globe,
  UserRound,
  LogOut,
  Send,
} from "lucide-react";
import { tools, groups, type BridgeTool } from "../lib/tools";

type Session = {
  sid: string;
  info: Record<string, any>;
  state: Record<string, any>;
  online: boolean;
  created_at: number;
  last_seen: number;
};
type Cmd = {
  id: number;
  sid: string;
  name: string;
  args: Record<string, any>;
  status: string;
  origin: string;
  result: any;
  created_at: number;
  completed_at: number;
};
type Event = {
  id: number;
  sid: string;
  kind: string;
  data: Record<string, any>;
  created_at: number;
};
type Agent = { id: string; name: string; model: string; online: boolean };
type Data = {
  sessions: Session[];
  commands: Cmd[];
  events: Event[];
  agents: Agent[];
  totals: { commands: number; events: number; errors: number };
};
const empty: Data = {
  sessions: [],
  commands: [],
  events: [],
  agents: [],
  totals: { commands: 0, events: 0, errors: 0 },
};
const initialCode =
  'local Players = game:GetService("Players")\nlocal player = Players.LocalPlayer\n\nreturn {\n    name = player.Name,\n    userId = player.UserId,\n    placeId = game.PlaceId\n}';
const fmt = (v: number) =>
  new Intl.NumberFormat("en", {
    notation: v > 9999 ? "compact" : "standard",
  }).format(v);
const time = (t: number) =>
  new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const ago = (t: number) => {
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  return s < 60
    ? s + "s ago"
    : s < 3600
      ? Math.floor(s / 60) + "m ago"
      : Math.floor(s / 3600) + "h ago";
};
const pretty = (v: any) => JSON.stringify(v, null, 2) ?? "nil";
const icons: Record<string, any> = {
  Session: Monitor,
  Execute: Terminal,
  World: Globe,
  "Data model": Boxes,
  Remotes: Radio,
  Scripts: FileCode2,
  Character: UserRound,
  Lifecycle: RotateCcw,
};
function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className={"brand-mark " + (small ? "small" : "")}>
      <ChevronsUp strokeWidth={2.5} />
    </div>
  );
}
function Dialog({
  title,
  sub,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  sub?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"modal " + (wide ? "wide" : "")}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-inner">
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Syntax({ code }: { code: string }) {
  return (
    <>
      {code
        .split(
          /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:local|return|function|end|if|then|else|true|false|nil|for|do|in)\b|\b\d+\b)/g,
        )
        .map((v, i) => (
          <span
            key={i}
            className={
              /^['"]/.test(v)
                ? "syn-string"
                : /^(local|return|function|end|if|then|else|true|false|nil|for|do|in)$/.test(
                      v,
                    )
                  ? "syn-key"
                  : /^\d+$/.test(v)
                    ? "syn-number"
                    : ""
            }
          >
            {v}
          </span>
        ))}
    </>
  );
}
function Editor({
  code,
  setCode,
  compact = false,
}: {
  code: string;
  setCode: (v: string) => void;
  compact?: boolean;
}) {
  const pre = useRef<HTMLPreElement>(null);
  const nums = useRef<HTMLDivElement>(null);
  return (
    <div className={"editor " + (compact ? "compact-editor" : "")}>
      <div className="line-numbers" ref={nums} aria-hidden="true">
        {code.split("\n").map((_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <div className="editor-content">
        <pre ref={pre} aria-hidden="true">
          <Syntax code={code} />
          {"\n"}
        </pre>
        <textarea
          aria-label="Luau code"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onScroll={(e) => {
            if (pre.current) {
              pre.current.scrollTop = e.currentTarget.scrollTop;
              pre.current.scrollLeft = e.currentTarget.scrollLeft;
            }
            if (nums.current)
              nums.current.scrollTop = e.currentTarget.scrollTop;
          }}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              const el = e.currentTarget;
              const start = el.selectionStart;
              const end = el.selectionEnd;
              setCode(code.slice(0, start) + "    " + code.slice(end));
              requestAnimationFrame(() => {
                el.selectionStart = el.selectionEnd = start + 4;
              });
            }
          }}
        />
      </div>
    </div>
  );
}
function Pill({ status }: { status: string }) {
  return (
    <span className={"pill status-" + status}>
      {status === "success" ? (
        <Check size={12} />
      ) : status === "error" || status === "expired" ? (
        <AlertCircle size={12} />
      ) : status === "running" ? (
        <Loader2 className="spin" size={12} />
      ) : status === "queued" ? (
        <Clock size={12} />
      ) : null}
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function App() {
  const [data, setData] = useState<Data>(empty);
  const [credentials, setCredentials] = useState({
    token: "",
    serviceAccess: "",
  });
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [streamState, setStreamState] = useState("connecting");
  const [page, setPage] = useState("Overview");
  const [selected, setSelected] = useState("");
  const [setup, setSetup] = useState<"executor" | "agent" | null>(null);
  const [tool, setTool] = useState<BridgeTool | null>(null);
  const [inspect, setInspect] = useState<Cmd | null>(null);
  const [sessionInspect, setSessionInspect] = useState<Session | null>(null);
  const [code, setCode] = useState(initialCode);
  const [running, setRunning] = useState(false);
  const [activeCommand, setActiveCommand] = useState<number | null>(null);
  const [latestResult, setLatestResult] = useState<any>(null);
  const [editorMode, setEditorMode] = useState("Luau");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("All tools");
  const [eventFilter, setEventFilter] = useState("All activity");
  const [historyFilter, setHistoryFilter] = useState("All commands");
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<Event[]>([]);
  const [toast, setToast] = useState("");
  const [copied, setCopied] = useState("");
  const [reveal, setReveal] = useState(false);
  const [theme, setTheme] = useState("dark");
  const [reduceMotion, setReduceMotion] = useState(false);
  const [density, setDensity] = useState("comfortable");
  const current = data.sessions.find((s) => s.sid === selected);
  const clients = data.sessions.filter((s) => s.online);
  const activeAgents = data.agents.filter((a) => a.online);
  const pending = data.commands.filter((c) =>
    ["queued", "running"].includes(c.status),
  ).length;
  const notify = useCallback((s: string) => {
    setToast(s);
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 4200);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const api = useCallback(async (path: string, payload?: any) => {
    const r = await fetch("/api/" + path, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : {},
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const j: any = await r.json();
    if (r.status === 401) { window.location.assign("/login"); throw new Error("Sign in to open your workspace."); }
    if (!r.ok) throw new Error(j.error || "The request failed.");
    return j;
  }, []);
  const boot = useCallback(async () => {
    try {
      setLoadError("");
      const j = await api("bootstrap");
      setCredentials({ token: j.token, serviceAccess: j.serviceAccess });
      setData(j);
      setReady(true);
    } catch (e) {
      setLoadError(
        e instanceof Error ? e.message : "Could not load the workspace.",
      );
    }
  }, [api]);
  useEffect(() => {
    void boot();
    try {
      setCode(localStorage.getItem("uplink.code") || initialCode);
      setTheme(localStorage.getItem("uplink.theme") || "dark");
      setReduceMotion(localStorage.getItem("uplink.motion") === "reduced");
      setDensity(localStorage.getItem("uplink.density") || "comfortable");
      setSelected(localStorage.getItem("uplink.session") || "");
    } catch {}
  }, [boot]);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem("uplink.code", code);
      } catch {}
    }, 300);
    return () => clearTimeout(t);
  }, [code]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = reduceMotion ? "reduced" : "full";
    document.documentElement.dataset.density = density;
    try {
      localStorage.setItem("uplink.theme", theme);
      localStorage.setItem("uplink.motion", reduceMotion ? "reduced" : "full");
      localStorage.setItem("uplink.density", density);
    } catch {}
  }, [theme, reduceMotion, density]);
  useEffect(() => {
    if (!ready) return;
    const es = new EventSource("/api/stream");
    es.onopen = () => setStreamState("live");
    es.onmessage = (e) => {
      try {
        setData(JSON.parse(e.data));
        setStreamState("live");
      } catch {}
    };
    es.onerror = () => setStreamState("reconnecting");
    return () => es.close();
  }, [ready]);
  useEffect(() => {
    if (!selected && clients.length === 1) setSelected(clients[0].sid);
    try {
      localStorage.setItem("uplink.session", selected);
    } catch {}
  }, [clients.length, selected]);
  useEffect(() => {
    if (activeCommand) {
      const c = data.commands.find((c) => c.id === activeCommand);
      if (c && !["queued", "running"].includes(c.status)) {
        setLatestResult({ status: c.status, result: c.result, id: c.id });
        setRunning(false);
        setActiveCommand(null);
      }
    }
  }, [data.commands, activeCommand]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        document.getElementById("run-command")?.click();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setPage("Tools");
        requestAnimationFrame(() =>
          document.getElementById("tool-search")?.focus(),
        );
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  function nav(p: string) {
    setPage(p);
    setQuery("");
    setGroup("All tools");
  }
  async function copy(value: string, id: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      notify(
        "Clipboard access is unavailable. Select and copy the text manually.",
      );
    }
  }
  async function run(
    name: string,
    args: Record<string, unknown>,
    sid = selected,
  ) {
    try {
      setRunning(true);
      const j = await api("admin/tools", {
        name,
        args,
        sid: sid || undefined,
        wait: false,
      });
      if (j.id && j.status === "queued") {
        setActiveCommand(j.id);
        setLatestResult({ status: "queued", id: j.id });
        notify(
          "Command queued for " +
            (data.sessions.find((s) => s.sid === sid)?.info.player ||
              "your client"),
        );
      } else {
        setLatestResult({ status: "success", result: j, id: j.id });
        setRunning(false);
        notify("Tool completed");
      }
      const next = await api("admin/state");
      setData(next);
      return true;
    } catch (e) {
      setRunning(false);
      notify(e instanceof Error ? e.message : "Command failed");
      return false;
    }
  }
  async function cancel(c: Cmd) {
    try {
      await api("commands/" + c.id, { action: "cancel" });
      setData(await api("admin/state"));
      notify("Queued command cancelled");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  function download() {
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob(
        [
          pretty({
            exportedAt: new Date().toISOString(),
            sessions: data.sessions,
            commands: data.commands,
            events: data.events,
          }),
        ],
        { type: "application/json" },
      ),
    );
    a.href = url;
    a.download = "uplink-session-log.json";
    a.click();
    URL.revokeObjectURL(url);
    notify("Session log exported");
  }
  const base = typeof window !== "undefined" ? window.location.origin : "";
  const snippet = `getgenv().GameLinkBase = ${JSON.stringify(base)}\ngetgenv().GameLinkToken = ${JSON.stringify(credentials.token)}\nloadstring(game:HttpGet(getgenv().GameLinkBase .. "/client.lua"))()`;
  const handoff = `Connect to my Uplink bridge using this private connection link:\n${base}/api/link/brief?t=${credentials.token}\n\nThe brief includes the token, API instructions, and all 28 tools. First read the brief, register the agent, and list online clients. Ask what I want to do before changing anything in Roblox. Pass the token with each request as x-link-token or ?t=. No second authentication header is required.`;
  function sessionSelect() {
    return (
      <div className="select-wrap session-select">
        <Monitor size={15} />
        <select
          aria-label="Active client"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Select a client</option>
          {data.sessions.map((s) => (
            <option key={s.sid} value={s.sid}>
              {s.info.player || s.sid}
              {s.online ? "" : " (offline)"}
            </option>
          ))}
        </select>
        <ChevronDown size={13} />
      </div>
    );
  }
  function clientList(full = false) {
    return (
      <section
        className={"panel clients-panel " + (full ? "full-clients" : "")}
      >
        <div className="panel-heading">
          <h2>
            <Monitor size={17} />
            Linked clients <span className="count">{clients.length}</span>
          </h2>
          <button
            className="icon-button"
            title="Link a client"
            aria-label="Link a client"
            onClick={() => setSetup("executor")}
          >
            <Plus size={17} />
          </button>
        </div>
        {data.sessions.length ? (
          <div className="client-list">
            {data.sessions.map((s) => (
              <button
                key={s.sid}
                className={
                  "client-card " + (s.sid === selected ? "selected" : "")
                }
                onClick={() => {
                  setSelected(s.sid);
                  setSessionInspect(s);
                }}
              >
                <div className="client-avatar">
                  <Gamepad2 size={21} />
                </div>
                <div className="client-info">
                  <strong>{s.info.displayName || s.info.player}</strong>
                  <span>
                    {s.info.publicName || s.info.placeName || "Roblox session"}
                  </span>
                  <small>
                    {s.info.executor || "Executor"} ·{" "}
                    {s.online ? "Connected" : ago(s.last_seen)}
                  </small>
                </div>
                <span
                  className={"client-state " + (s.online ? "connected" : "")}
                >
                  {s.online ? <Link2 size={15} /> : <WifiOff size={15} />}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="empty-client">
            <div className="client-illustration">
              <div className="floating-icon first">
                <Code2 size={18} />
              </div>
              <div className="monitor-art">
                <Monitor size={34} strokeWidth={1.4} />
              </div>
              <div className="floating-icon last">
                <Link2 size={17} />
              </div>
            </div>
            <h3>No clients linked</h3>
            <p>
              Link a Roblox client to explore your game
              <br className="desktop-break" /> and run commands from one place.
            </p>
            <button
              className="button subtle small-button"
              onClick={() => setSetup("executor")}
            >
              <Plus size={15} />
              Link your first client
            </button>
          </div>
        )}
        <div className="panel-foot">
          <Shield size={13} />
          <span>Only your workspace can access these clients</span>
        </div>
      </section>
    );
  }
  function agentPanel() {
    return (
      <section className="panel agent-panel">
        <div className="agent-icon">
          <Zap size={20} />
        </div>
        <div className="agent-copy">
          <h3>
            {activeAgents.length
              ? activeAgents.map((a) => a.name).join(", ")
              : "Connect an AI agent"}
          </h3>
          <p>
            {activeAgents.length
              ? activeAgents
                  .map((a) => a.model)
                  .filter(Boolean)
                  .join(" · ") || "Connected to your workspace"
              : "Work with an agent in your linked session."}
          </p>
        </div>
        <button
          className="icon-button agent-link"
          aria-label="Set up AI agent"
          onClick={() => setSetup("agent")}
        >
          <Link2 size={18} />
        </button>
        <button className="agent-bottom" onClick={() => setSetup("agent")}>
          {activeAgents.length ? "View agent handoff" : "Copy an agent handoff"}
          <Copy size={13} />
        </button>
      </section>
    );
  }
  function resultView() {
    return (
      <div className="result-body">
        {latestResult ? (
          <>
            <div className="result-meta">
              <Pill status={latestResult.status} />
              {latestResult.id && <span>Command #{latestResult.id}</span>}
              <button
                className="icon-button"
                aria-label="Copy result"
                onClick={() =>
                  copy(pretty(latestResult.result ?? latestResult), "result")
                }
              >
                <Copy size={14} />
              </button>
            </div>
            {["queued", "running"].includes(latestResult.status) ? (
              <div className="result-wait">
                <Loader2 size={17} className="spin" />
                Waiting for the client response…
              </div>
            ) : (
              <pre>
                {pretty(
                  latestResult.result && "value" in latestResult.result
                    ? latestResult.result.value
                    : latestResult.result,
                )}
              </pre>
            )}
          </>
        ) : (
          <div className="result-placeholder">
            <Terminal size={17} />
            <span>Run a command to see its result here.</span>
            <kbd>Ctrl ↵</kbd>
          </div>
        )}
      </div>
    );
  }
  function workspacePanel(full = false) {
    return (
      <section
        className={"panel command-panel " + (full ? "full-workspace" : "")}
      >
        <div className="panel-heading">
          <h2>
            <Terminal size={17} />
            Command workspace
          </h2>
          {sessionSelect()}
        </div>
        <div className="workspace-toolbar">
          <div className="segmented" aria-label="Workspace mode">
            {["Luau", "Tools"].map((m) => (
              <button
                key={m}
                className={editorMode === m ? "active" : ""}
                onClick={() => setEditorMode(m)}
              >
                {m === "Luau" ? <Code2 size={14} /> : <Boxes size={14} />} {m}
              </button>
            ))}
          </div>
          <span className="autosave">
            <Check size={12} />
            Saved on this device
          </span>
        </div>
        {editorMode === "Luau" ? (
          <Editor code={code} setCode={setCode} compact={!full} />
        ) : (
          <div className="quick-tools">
            {[
              "get-client",
              "get-game",
              "get-players",
              "find-instances",
              "list-remotes",
              "console-logs",
            ].map((n) => {
              const t = tools.find((t) => t.name === n)!;
              const I = icons[t.group];
              return (
                <button key={n} onClick={() => setTool(t)}>
                  <I size={17} />
                  <div>
                    <strong>{t.name}</strong>
                    <span>{t.desc}</span>
                  </div>
                  <ChevronRight size={14} />
                </button>
              );
            })}
          </div>
        )}
        <div className="editor-footer">
          <div className="editor-language">
            <span className="lua-mark">L</span>Luau{" "}
            <span className="muted">UTF-8</span>
          </div>
          <div className="run-group">
            {!current?.online && (
              <span className="run-hint">Link a client to run</span>
            )}
            <button
              id="run-command"
              className="button primary run-button"
              disabled={
                !ready ||
                (editorMode === "Luau" &&
                  (!current?.online || running || !code.trim()))
              }
              onClick={() =>
                editorMode === "Tools"
                  ? nav("Tools")
                  : void run("execute-lua", { code })
              }
            >
              {running ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Play size={14} fill="currentColor" />
              )}
              {editorMode === "Tools" ? "Browse tools" : "Run"}
              <kbd>Ctrl ↵</kbd>
            </button>
          </div>
        </div>
        <div className="output-heading">
          <span>OUTPUT</span>
          <span>{latestResult ? "Latest result" : "Ready when you are"}</span>
        </div>
        {resultView()}
      </section>
    );
  }
  function activityPanel(full = false) {
    const all = paused ? frozen : data.events;
    const list = all.filter(
      (e) =>
        (eventFilter === "All activity" ||
          (eventFilter === "Commands"
            ? ["command", "result", "cancelled", "error"].includes(e.kind)
            : eventFilter === "Connections"
              ? ["connected", "disconnected", "agent"].includes(e.kind)
              : e.kind === "remote")) &&
        (!query || pretty(e).toLowerCase().includes(query.toLowerCase())),
    );
    return (
      <section
        className={"panel activity-panel " + (full ? "full-activity" : "")}
      >
        <div className="panel-heading">
          <h2>
            <Activity size={17} />
            Live activity <span className="count">{data.totals.events}</span>
          </h2>
          <div className="heading-actions">
            {full && (
              <label className="search-field small-search">
                <Search size={16} />
                <input
                  aria-label="Search activity"
                  placeholder="Search activity…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
            <div className="select-wrap">
              <select
                aria-label="Activity filter"
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
              >
                {[
                  "All activity",
                  "Commands",
                  "Connections",
                  "Remote calls",
                ].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <ChevronDown size={13} />
            </div>
            <button
              className={"icon-button " + (paused ? "active" : "")}
              aria-label={paused ? "Resume activity" : "Pause activity"}
              title={paused ? "Resume activity" : "Pause activity"}
              onClick={() => {
                if (!paused) setFrozen(data.events);
                setPaused(!paused);
              }}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
            <button
              className="icon-button"
              aria-label="Export session log"
              title="Export session log"
              onClick={download}
            >
              <Download size={15} />
            </button>
          </div>
        </div>
        {list.length ? (
          <div className="event-list">
            {list.slice(0, full ? 150 : 5).map((e) => (
              <div className="event-row" key={e.id}>
                <span className={"event-icon event-" + e.kind}>
                  {e.kind === "command" ? (
                    <Terminal size={15} />
                  ) : e.kind === "result" ? (
                    <Check size={15} />
                  ) : e.kind === "error" ? (
                    <AlertCircle size={15} />
                  ) : e.kind === "remote" ? (
                    <Radio size={15} />
                  ) : (
                    <Link2 size={15} />
                  )}
                </span>
                <div>
                  <strong>
                    {e.kind === "command"
                      ? e.data.name
                      : e.kind === "result"
                        ? "Command completed"
                        : e.kind === "error"
                          ? "Command failed"
                          : e.kind === "connected"
                            ? (e.data.player || "Client") + " connected"
                            : e.kind === "agent"
                              ? (e.data.name || "Agent") + " connected"
                              : e.kind === "remote"
                                ? e.data.remote || "Remote call"
                                : e.kind === "disconnected"
                                  ? "Client disconnected"
                                  : e.kind === "cancelled"
                                    ? "Command cancelled"
                                    : e.kind}
                  </strong>
                  <p>
                    {e.data.error ||
                      e.data.place ||
                      e.data.origin ||
                      e.data.method ||
                      e.data.msg ||
                      e.sid ||
                      "Workspace"}
                  </p>
                </div>
                <time>{time(e.created_at)}</time>
              </div>
            ))}
          </div>
        ) : (
          <div className="activity-empty">
            <div className="waveform" aria-hidden="true">
              {[12, 20, 11, 29, 18, 36, 23, 14, 27, 15, 10].map((h, i) => (
                <span key={i} style={{ height: h }} />
              ))}
            </div>
            <div>
              <h3>
                {query || eventFilter !== "All activity"
                  ? "No matching activity"
                  : "A clear view of everything that happens"}
              </h3>
              <p>
                {query || eventFilter !== "All activity"
                  ? "Try another search or filter."
                  : "Commands, connections, and results will appear here in real time."}
              </p>
            </div>
            <span className="empty-label">
              {paused ? "Paused" : "Waiting for activity"}
            </span>
          </div>
        )}
        {!full && list.length > 5 && (
          <button
            className="text-button activity-more"
            onClick={() => nav("Activity")}
          >
            View all activity
          </button>
        )}
      </section>
    );
  }
  function toolCatalog() {
    const matches = tools.filter(
      (t) =>
        (group === "All tools" || t.group === group) &&
        (t.name + " " + t.desc).toLowerCase().includes(query.toLowerCase()),
    );
    return (
      <>
        <div className="catalog-controls">
          <label className="search-field">
            <Search size={18} />
            <input
              id="tool-search"
              aria-label="Search tools"
              placeholder="Search tools by name or function…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd>Ctrl K</kbd>
          </label>
          {sessionSelect()}
        </div>
        <div className="group-filters">
          {["All tools", ...groups].map((g) => (
            <button
              key={g}
              className={g === group ? "active" : ""}
              onClick={() => setGroup(g)}
            >
              {g}
              {g === "All tools" && <span>28</span>}
            </button>
          ))}
        </div>
        <div className="tool-grid">
          {matches.map((t) => {
            const I = icons[t.group];
            return (
              <button
                key={t.name}
                className="panel tool-card"
                onClick={() => setTool(t)}
              >
                <div className="tool-card-top">
                  <div className="tool-icon">
                    <I size={20} />
                  </div>
                  <span>{t.group}</span>
                </div>
                <h3>{t.name}</h3>
                <p>{t.desc}</p>
                <div className="tool-card-bottom">
                  <span>
                    {t.params.length
                      ? t.params.filter((p) => p.required).length +
                        " required · " +
                        t.params.length +
                        " parameters"
                      : "No parameters"}
                  </span>
                  <Plus size={16} />
                </div>
              </button>
            );
          })}
        </div>
        {!matches.length && (
          <div className="standalone-empty">
            <Search size={26} />
            <h3>No matching tools</h3>
            <p>Try another name or choose a different category.</p>
            <button
              className="button subtle"
              onClick={() => {
                setQuery("");
                setGroup("All tools");
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </>
    );
  }
  function commandHistory() {
    const matches = data.commands.filter(
      (c) =>
        (historyFilter === "All commands" ||
          c.status === historyFilter.toLowerCase()) &&
        (!query ||
          (c.name + " " + c.sid + " " + pretty(c.args))
            .toLowerCase()
            .includes(query.toLowerCase())),
    );
    return (
      <section className="panel history-panel">
        <div className="panel-heading">
          <label className="search-field small-search">
            <Search size={16} />
            <input
              aria-label="Search command history"
              placeholder="Search commands…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="heading-actions">
            <div className="select-wrap">
              <select
                aria-label="Command status"
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
              >
                {[
                  "All commands",
                  "Success",
                  "Error",
                  "Queued",
                  "Running",
                  "Cancelled",
                  "Expired",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <ChevronDown size={13} />
            </div>
            <button className="button subtle small-button" onClick={download}>
              <Download size={14} />
              Export
            </button>
          </div>
        </div>
        {matches.length ? (
          <div className="history-scroll">
            <table>
              <thead>
                <tr>
                  <th>COMMAND</th>
                  <th>CLIENT</th>
                  <th>STATUS</th>
                  <th>TIME</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {matches.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <button
                        className="command-name"
                        onClick={() => setInspect(c)}
                      >
                        <Terminal size={14} />
                        {c.name}
                        <span>#{c.id}</span>
                      </button>
                    </td>
                    <td>
                      {data.sessions.find((s) => s.sid === c.sid)?.info
                        .player ||
                        c.sid ||
                        "Workspace"}
                    </td>
                    <td>
                      <Pill status={c.status} />
                    </td>
                    <td>{time(c.created_at)}</td>
                    <td>
                      {c.status === "queued" ? (
                        <button
                          className="icon-button"
                          aria-label={"Cancel command " + c.id}
                          onClick={() => void cancel(c)}
                        >
                          <X size={15} />
                        </button>
                      ) : (
                        <button
                          className="icon-button"
                          aria-label={"View command " + c.id}
                          onClick={() => setInspect(c)}
                        >
                          <ChevronRight size={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="standalone-empty">
            <History size={30} />
            <h3>
              {query || historyFilter !== "All commands"
                ? "No matching commands"
                : "Your command history starts here"}
            </h3>
            <p>Every command keeps its arguments, status, and result.</p>
            <button className="button subtle" onClick={() => nav("Workspace")}>
              Open workspace
            </button>
          </div>
        )}
        <div className="panel-foot">
          Showing the latest {Math.min(100, data.commands.length)} commands ·
          Results saved across sessions
        </div>
      </section>
    );
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button
          className="brand-home"
          aria-label="Uplink overview"
          onClick={() => nav("Overview")}
        >
          <Logo />
        </button>
        <div className="rail-nav">
          {[
            { name: "Overview", icon: LayoutDashboard },
            { name: "Workspace", icon: Terminal },
            { name: "Tools", icon: Boxes },
            { name: "Activity", icon: Activity },
            { name: "History", icon: History },
          ].map(({ name, icon: I }) => (
            <button
              key={name}
              className={"nav-icon " + (page === name ? "active" : "")}
              data-tooltip={name}
              aria-label={name}
              aria-current={page === name ? "page" : undefined}
              onClick={() => nav(name)}
            >
              <I size={21} strokeWidth={1.7} />
              {name === "Tools" && <span className="rail-badge">28</span>}
            </button>
          ))}
        </div>
        <div className="rail-bottom">
          <button
            className={"nav-icon " + (page === "Settings" ? "active" : "")}
            data-tooltip="Settings"
            aria-label="Settings"
            onClick={() => nav("Settings")}
          >
            <Settings size={21} strokeWidth={1.7} />
          </button>
          <button
            className="user-avatar"
            title="Your private workspace"
            aria-label="Workspace settings"
            onClick={() => nav("Settings")}
          >
            T
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <button className="wordmark" onClick={() => nav("Overview")}>
            uplink<span className="version-tag">v2</span>
          </button>
          <div className="topbar-divider" />
          <div className="breadcrumb">
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{page}</strong>
          </div>
          <div className="topbar-right">
            <span className="private-badge">
              <Shield size={13} />
              Private workspace
            </span>
            <button
              className="button subtle top-agent"
              onClick={() => setSetup("agent")}
            >
              <Zap size={15} />
              Connect agent
            </button>
            <button
              className="button primary"
              onClick={() => setSetup("executor")}
            >
              <Plus size={16} />
              Link client
            </button>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">YOUR BRIDGE TO ROBLOX</div>
              <h1>
                {page === "Overview"
                  ? "Your session, connected."
                  : page === "Workspace"
                    ? "Make something happen."
                    : page === "Tools"
                      ? "The right tool. One click away."
                      : page === "Activity"
                        ? "Every action, in view."
                        : page === "History"
                          ? "Pick up where you left off."
                          : "Make it yours."}
              </h1>
              <p>
                {page === "Overview"
                  ? "Your clients, commands, and AI. All in one workspace."
                  : page === "Workspace"
                    ? "Write Luau, inspect your game, and see the result."
                    : page === "Tools"
                      ? "28 tools to explore, inspect, and control your linked clients."
                      : page === "Activity"
                        ? "Follow connections, commands, and remote calls as they happen."
                        : page === "History"
                          ? "A persistent record of your latest 100 commands."
                          : "A few preferences for a workspace that feels right."}
              </p>
            </div>
            <div
              className={
                "connection-indicator " + (streamState === "live" ? "live" : "")
              }
            >
              <Radio size={15} />
              {streamState === "live"
                ? "Live updates"
                : streamState === "reconnecting"
                  ? "Reconnecting…"
                  : "Connecting…"}
              <span className="key-hint">
                {clients.length} {clients.length === 1 ? "client" : "clients"}
              </span>
            </div>
          </div>
          {loadError && (
            <div className="error-banner">
              <AlertCircle size={18} />
              <span>{loadError}</span>
              <button className="text-button" onClick={() => void boot()}>
                Retry
              </button>
            </div>
          )}
          {!ready && !loadError && (
            <div className="loading-banner">
              <Loader2 className="spin" size={17} />
              Opening your workspace…
            </div>
          )}
          {page === "Overview" && (
            <>
              <div className="stats-grid">
                <div className="panel stat-card">
                  <div className="stat-label">
                    <Monitor size={16} />
                    Linked clients
                    <span className="stat-corner">
                      <Link2 size={15} />
                    </span>
                  </div>
                  <div className="stat-value">
                    {fmt(clients.length)}
                    <span>
                      {clients.length
                        ? "Connected and ready"
                        : "Ready for your first connection"}
                    </span>
                  </div>
                  <div className="stat-track">
                    <span style={{ width: clients.length ? "100%" : "14%" }} />
                  </div>
                </div>
                <div className="panel stat-card">
                  <div className="stat-label">
                    <Boxes size={16} />
                    Available tools
                    <span className="stat-corner">
                      <Code2 size={15} />
                    </span>
                  </div>
                  <div className="stat-value">
                    28<span>Built for your entire session</span>
                  </div>
                  <div className="stat-chips">
                    <span>Inspect</span>
                    <span>Execute</span>
                    <span>Explore</span>
                  </div>
                </div>
                <div className="panel stat-card">
                  <div className="stat-label">
                    <Terminal size={16} />
                    Commands run
                    <span className="stat-corner">
                      <Activity size={15} />
                    </span>
                  </div>
                  <div className="stat-value">
                    {fmt(data.totals.commands)}
                    <span>
                      {pending
                        ? pending + " pending"
                        : data.totals.commands
                          ? data.totals.errors + " errors recorded"
                          : "No commands yet"}
                    </span>
                  </div>
                  <div className="mini-bars" aria-hidden="true">
                    {[
                      10, 18, 13, 24, 15, 29, 20, 34, 24, 38, 29, 23, 35, 27,
                      40, 33, 43, 36, 48, 37, 42, 51, 45, 55, 46,
                    ].map((h, i) => (
                      <i key={i} style={{ height: h + "%" }} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="dashboard-grid">
                {workspacePanel()}
                <div className="right-stack">
                  {clientList()}
                  {agentPanel()}
                </div>
              </div>
              {activityPanel()}
            </>
          )}
          {page === "Workspace" && (
            <div className="workspace-grid">
              {workspacePanel(true)}
              <div className="right-stack">
                {clientList()}
                {agentPanel()}
                <div className="panel shortcut-panel">
                  <Keyboard size={18} />
                  <div>
                    <h3>A little faster</h3>
                    <p>
                      <kbd>Ctrl Enter</kbd> Run your code
                    </p>
                    <p>
                      <kbd>Ctrl K</kbd> Find a tool
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
          {page === "Tools" && toolCatalog()}
          {page === "Activity" && activityPanel(true)}
          {page === "History" && commandHistory()}
          {page === "Settings" && (
            <div className="settings-grid">
              <section className="panel settings-panel">
                <h2>Appearance</h2>
                <p>Keep the focus on your session.</p>
                <div className="setting-row">
                  <div>
                    <h3>Theme</h3>
                    <p>Choose a light or dark workspace.</p>
                  </div>
                  <div className="segmented">
                    <button
                      className={theme === "dark" ? "active" : ""}
                      onClick={() => setTheme("dark")}
                    >
                      <Moon size={15} />
                      Dark
                    </button>
                    <button
                      className={theme === "light" ? "active" : ""}
                      onClick={() => setTheme("light")}
                    >
                      <Sun size={15} />
                      Light
                    </button>
                  </div>
                </div>
                <div className="setting-row">
                  <div>
                    <h3>Reduced motion</h3>
                    <p>Keep transitions to a minimum.</p>
                  </div>
                  <button
                    className={"switch " + (reduceMotion ? "on" : "")}
                    role="switch"
                    aria-checked={reduceMotion}
                    aria-label="Reduced motion"
                    onClick={() => setReduceMotion(!reduceMotion)}
                  >
                    <span />
                  </button>
                </div>
                <div className="setting-row">
                  <div>
                    <h3>Compact spacing</h3>
                    <p>Fit a little more on the screen.</p>
                  </div>
                  <button
                    className={"switch " + (density === "compact" ? "on" : "")}
                    role="switch"
                    aria-checked={density === "compact"}
                    aria-label="Compact spacing"
                    onClick={() =>
                      setDensity(
                        density === "compact" ? "comfortable" : "compact",
                      )
                    }
                  >
                    <span />
                  </button>
                </div>
              </section>
              <section className="panel settings-panel">
                <h2>Workspace access</h2>
                <p>Your clients and agents share one private workspace.</p>
                <label className="field-label">WORKSPACE TOKEN</label>
                <div className="token-field">
                  <input
                    aria-label="Workspace token"
                    readOnly
                    type={reveal ? "text" : "password"}
                    value={credentials.token}
                  />
                  <button
                    className="icon-button"
                    aria-label={reveal ? "Hide token" : "Reveal token"}
                    onClick={() => setReveal(!reveal)}
                  >
                    {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Copy workspace token"
                    onClick={() => void copy(credentials.token, "token")}
                  >
                    {copied === "token" ? (
                      <Check size={16} />
                    ) : (
                      <Copy size={16} />
                    )}
                  </button>
                </div>
                <div className="access-note">
                  <Shield size={17} />
                  <p>
                    Keep setup snippets and agent handoffs private. They contain
                    access credentials for your clients.
                  </p>
                </div>
                <button
                  className="button subtle"
                  onClick={() => setSetup("agent")}
                >
                  <Link2 size={15} />
                  Agent connection details
                </button>
              </section>
              <section className="panel settings-panel">
                <h2>Your data</h2>
                <p>
                  Sessions and command results are saved to your workspace.
                  Editor drafts and appearance preferences stay on this device.
                </p>
                <button className="button subtle" onClick={download}>
                  <Download size={15} />
                  Export session log
                </button>
              </section>
              <section className="panel settings-panel">
                <h2>
                  Uplink <span className="version-tag">2.0</span>
                </h2>
                <p>
                  A direct line between your Roblox session and the tools you
                  use.
                </p>
                <div className="about-tags">
                  <span>28 tools</span>
                  <span>Multiple clients</span>
                  <span>Live activity</span>
                </div>
              </section>
            </div>
          )}
          <footer className="page-footer">
            <span>
              Uplink <span className="footer-slash">/</span> A direct line to
              your game.
            </span>
            <span>
              <Code2 size={13} />
              Built for your workflow
            </span>
          </footer>
        </main>
      </div>
      {setup && (
        <Dialog
          title={
            setup === "executor" ? "Link your client" : "Connect your AI agent"
          }
          sub={
            setup === "executor"
              ? "One snippet. A direct connection to your game."
              : "Your session context, ready for your next conversation."
          }
          onClose={() => setSetup(null)}
          wide
        >
          <div className="setup-tabs segmented">
            <button
              className={setup === "executor" ? "active" : ""}
              onClick={() => setSetup("executor")}
            >
              <Monitor size={16} />
              Roblox client
            </button>
            <button
              className={setup === "agent" ? "active" : ""}
              onClick={() => setSetup("agent")}
            >
              <Zap size={16} />
              AI agent
            </button>
          </div>
          <div className="setup-instructions">
            <span className="step-icon">
              {setup === "executor" ? <Code2 size={19} /> : <Copy size={19} />}
            </span>
            <div>
              <h3>
                {setup === "executor"
                  ? "Run this in your executor"
                  : "Paste the handoff into your AI chat"}
              </h3>
              <p>
                {setup === "executor"
                  ? "Open Roblox, join your game, and execute the copied snippet. Your client will appear here."
                  : "The handoff includes API details and credentials. Your agent can discover tools and select your linked client."}
              </p>
            </div>
          </div>
          <div className="snippet-block">
            <div className="snippet-heading">
              <span>
                {setup === "executor"
                  ? "client-setup.luau"
                  : "agent-handoff.txt"}
              </span>
              <button
                className="icon-button"
                aria-label={reveal ? "Hide credentials" : "Show credentials"}
                onClick={() => setReveal(!reveal)}
              >
                {reveal ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            <pre>
              {(setup === "executor" ? snippet : handoff)
                .replaceAll(
                  credentials.token || "____",
                  reveal ? credentials.token : "<workspace token>",
                )
                .replaceAll(
                  credentials.serviceAccess || "____",
                  reveal
                    ? credentials.serviceAccess
                    : "<private service access>",
                )}
            </pre>
          </div>
          <div className="setup-note">
            <Shield size={15} />
            <span>
              Copy includes private credentials. Share only with a client or
              agent you trust.
            </span>
          </div>
          <div className="modal-footer">
            <span className="setup-wait">
              <Plug size={16} />
              {setup === "executor"
                ? clients.length
                  ? clients.length +
                    " linked " +
                    (clients.length === 1 ? "client" : "clients")
                  : "Waiting for your client"
                : activeAgents.length
                  ? activeAgents.length + " connected agent"
                  : "Waiting for your agent"}
            </span>
            <button
              className="button primary"
              disabled={!ready}
              onClick={() =>
                void copy(setup === "executor" ? snippet : handoff, "setup")
              }
            >
              {copied === "setup" ? <Check size={16} /> : <Copy size={16} />}{" "}
              {copied === "setup"
                ? "Copied"
                : setup === "executor"
                  ? "Copy setup snippet"
                  : "Copy agent handoff"}
            </button>
          </div>
        </Dialog>
      )}
      {tool && (
        <ToolDialog
          tool={tool}
          current={current}
          sessionControl={sessionSelect()}
          running={running}
          onClose={() => setTool(null)}
          onRun={async (args) => {
            if (await run(tool.name, args)) {
              setTool(null);
              setPage("Workspace");
            }
          }}
        />
      )}
      {inspect && (
        <Dialog
          title={inspect.name + " #" + inspect.id}
          sub={"Executed " + new Date(inspect.created_at).toLocaleString()}
          onClose={() => setInspect(null)}
          wide
        >
          <div className="detail-status">
            <Pill
              status={
                data.commands.find((c) => c.id === inspect.id)?.status ||
                inspect.status
              }
            />
            <span>
              {inspect.origin} ·{" "}
              {data.sessions.find((s) => s.sid === inspect.sid)?.info.player ||
                inspect.sid}
            </span>
          </div>
          <h3 className="detail-label">ARGUMENTS</h3>
          <pre className="detail-code">{pretty(inspect.args)}</pre>
          <h3 className="detail-label">RESULT</h3>
          <pre className="detail-code">
            {pretty(
              (data.commands.find((c) => c.id === inspect.id) || inspect)
                .result,
            ) || "No result yet"}
          </pre>
          <div className="modal-footer">
            <button
              className="button subtle"
              onClick={() => void copy(pretty(inspect), "command")}
            >
              {copied === "command" ? <Check size={15} /> : <Copy size={15} />}
              Copy details
            </button>
            <button
              className="button primary"
              disabled={
                running ||
                !data.sessions.find((s) => s.sid === inspect.sid)?.online
              }
              onClick={() => {
                void run(inspect.name, inspect.args, inspect.sid);
                setInspect(null);
                setPage("Workspace");
              }}
            >
              <RotateCcw size={15} />
              Run again
            </button>
          </div>
        </Dialog>
      )}
      {sessionInspect && (
        <Dialog
          title={
            sessionInspect.info.displayName ||
            sessionInspect.info.player ||
            "Client details"
          }
          sub={sessionInspect.info.publicName || sessionInspect.info.placeName}
          onClose={() => setSessionInspect(null)}
        >
          <div className="session-detail-grid">
            {Object.entries({
              ...sessionInspect.info,
              ...(data.sessions.find((s) => s.sid === sessionInspect.sid)
                ?.state || sessionInspect.state),
            })
              .filter(([k]) => !["sid"].includes(k))
              .map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <strong>
                    {typeof v === "object" ? JSON.stringify(v) : String(v)}
                  </strong>
                </div>
              ))}
          </div>
          <div className="modal-footer">
            <button
              className="button subtle"
              onClick={async () => {
                try {
                  await api("admin/session", {
                    sid: sessionInspect.sid,
                    action: "unlink",
                  });
                  setData(await api("admin/state"));
                  setSessionInspect(null);
                  notify(
                    "Client unlinked. Run a new setup snippet to reconnect.",
                  );
                } catch (e) {
                  notify((e as Error).message);
                }
              }}
            >
              <Unplug size={15} />
              Unlink client
            </button>
            <button
              className="button primary"
              onClick={() => {
                setSelected(sessionInspect.sid);
                setSessionInspect(null);
                nav("Workspace");
              }}
            >
              <Terminal size={15} />
              Open workspace
            </button>
          </div>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          <span>{toast}</span>
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
function ToolDialog({
  tool,
  current,
  sessionControl,
  running,
  onClose,
  onRun,
}: {
  tool: BridgeTool;
  current?: Session;
  sessionControl: React.ReactNode;
  running: boolean;
  onClose: () => void;
  onRun: (args: Record<string, unknown>) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      tool.params.map((p) => [
        p.name,
        p.default === undefined
          ? ""
          : typeof p.default === "object"
            ? pretty(p.default)
            : String(p.default),
      ]),
    ),
  );
  const [error, setError] = useState("");
  const I = icons[tool.group];
  const serverTool = ["list-sessions", "remote-traffic"].includes(tool.name);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const args: Record<string, unknown> = {};
      for (const p of tool.params) {
        const v = values[p.name];
        if (!v) {
          if (p.required) throw new Error(p.name + " is required.");
          continue;
        }
        if (p.type === "number") {
          const n = Number(v);
          if (!Number.isFinite(n))
            throw new Error(p.name + " must be a number.");
          args[p.name] = n;
        } else if (p.type === "boolean") args[p.name] = v === "true";
        else if (p.type === "array" || p.type === "object") {
          try {
            args[p.name] = JSON.parse(v);
          } catch {
            throw new Error(p.name + " must be valid JSON.");
          }
        } else args[p.name] = v;
      }
      setError("");
      await onRun(args);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Dialog title={tool.name} sub={tool.desc} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="tool-dialog-meta">
          <span className="tool-group">
            <I size={15} />
            {tool.group}
          </span>
          {sessionControl}
        </div>
        {tool.params.length ? (
          <div className="tool-form">
            {tool.params.map((p) => (
              <label key={p.name}>
                <span>
                  {p.name}
                  <small>
                    {p.required ? "Required" : "Optional"} · {p.type}
                  </small>
                </span>
                {p.type === "boolean" ? (
                  <div className="select-wrap">
                    <select
                      aria-label={p.name}
                      value={values[p.name]}
                      onChange={(e) =>
                        setValues({ ...values, [p.name]: e.target.value })
                      }
                    >
                      <option value="">Not set</option>
                      <option value="true">True</option>
                      <option value="false">False</option>
                    </select>
                    <ChevronDown size={13} />
                  </div>
                ) : p.type === "object" ||
                  p.type === "array" ||
                  p.name === "code" ? (
                  <textarea
                    aria-label={p.name}
                    required={p.required}
                    rows={p.name === "code" ? 8 : 3}
                    value={values[p.name]}
                    onChange={(e) =>
                      setValues({ ...values, [p.name]: e.target.value })
                    }
                    placeholder={
                      p.type === "array"
                        ? "[]"
                        : p.type === "object"
                          ? "{}"
                          : "return game.PlaceId"
                    }
                    spellCheck={false}
                  />
                ) : (
                  <input
                    aria-label={p.name}
                    required={p.required}
                    type={p.type === "number" ? "number" : "text"}
                    step="any"
                    value={values[p.name]}
                    onChange={(e) =>
                      setValues({ ...values, [p.name]: e.target.value })
                    }
                    placeholder={
                      p.name === "path"
                        ? "Workspace.Part"
                        : p.name === "user"
                          ? "Username"
                          : undefined
                    }
                  />
                )}
              </label>
            ))}
          </div>
        ) : (
          <div className="no-params">
            <CheckCircle2 size={18} />
            This tool is ready to run. No parameters needed.
          </div>
        )}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {!current?.online && !serverTool && (
          <p className="form-error">
            Link and select an online client to use this tool.
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button subtle" onClick={onClose}>
            Cancel
          </button>
          <button
            className="button primary"
            type="submit"
            disabled={running || (!current?.online && !serverTool)}
          >
            {running ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <Play size={15} />
            )}
            Run tool
          </button>
        </div>
      </form>
    </Dialog>
  );
}
