"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Copy,
  Download,
  Link2,
  Loader2,
  LogOut,
  Monitor,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Settings2,
  Shield,
  Terminal,
  Unplug,
  WifiOff,
  X,
} from "lucide-react";
import type { Dashboard, Client, BridgeEvent } from "../lib/types";
const empty: Dashboard = {
  clients: [],
  agents: [],
  active: [],
  events: [],
  revision: "",
};
const stringify = (value: any) => JSON.stringify(value, null, 2);
function since(t: number) {
  const n = Math.max(0, Math.floor((Date.now() - t) / 1000));
  return n < 60
    ? n + "s ago"
    : n < 3600
      ? Math.floor(n / 60) + "m ago"
      : Math.floor(n / 3600) + "h ago";
}
function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-head">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function ValueTree({ value, depth = 0 }: { value: any; depth?: number }) {
  if (value === null || value === undefined)
    return <span className="value-muted">null</span>;
  if (typeof value !== "object")
    return (
      <span className={"value value-" + typeof value}>{String(value)}</span>
    );
  const entries = Object.entries(value);
  if (!entries.length)
    return (
      <span className="value-muted">{Array.isArray(value) ? "[]" : "{}"}</span>
    );
  return (
    <div className="value-tree">
      {entries.map(([key, v]) => (
        <div className="tree-entry" key={key}>
          {v && typeof v === "object" ? (
            <details open={depth < 1}>
              <summary>
                <ChevronRight size={14} />
                <span>{key}</span>
                <small>
                  {Array.isArray(v)
                    ? v.length + " items"
                    : Object.keys(v).length + " fields"}
                </small>
              </summary>
              <ValueTree value={v} depth={depth + 1} />
            </details>
          ) : (
            <div className="tree-leaf">
              <span>{key}</span>
              <ValueTree value={v} depth={depth + 1} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
export default function DashboardPage({
  initial,
}: {
  initial?: { data: Dashboard; token: string; base: string };
}) {
  const [data, setData] = useState<Dashboard>(initial?.data || empty);
  const [token, setToken] = useState(initial?.token || "");
  const [base, setBase] = useState(initial?.base || "");
  const [ready, setReady] = useState(!!initial);
  const [loadError, setLoadError] = useState("");
  const [connection, setConnection] = useState(initial ? "Live" : "Connecting");
  const [page, setPage] = useState("Sessions");
  const [selected, setSelected] = useState(initial?.data.clients[0]?.id || "");
  const [query, setQuery] = useState("");
  const [view, setView] = useState("Context");
  const [dialog, setDialog] = useState<"client" | "agent" | "revoke" | null>(
    null,
  );
  const [copied, setCopied] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState("");
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<BridgeEvent[]>([]);
  const [eventFilter, setEventFilter] = useState("all");
  const [reduced, setReduced] = useState(false);
  const client = data.clients.find((c) => c.id === selected);
  const online = data.clients.filter((c) => c.online);
  const activeAgents = data.agents.filter((a) => a.online);
  const active = data.active.filter(
    (r) => !selected || r.clientId === selected,
  );
  const notify = useCallback((s: string) => setToast(s), []);
  const api = useCallback(async (path: string, body?: any) => {
    const res = await fetch("/api/" + path, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await res.json();
    if (res.status === 401) {
      window.location.assign("/login");
      throw new Error("Sign in to continue.");
    }
    if (!res.ok)
      throw new Error(
        j.error?.message || j.error || "Request failed. Try again.",
      );
    return j;
  }, []);
  const load = useCallback(async () => {
    try {
      setLoadError("");
      const j = await api("dashboard");
      setData(j);
      setToken(j.token);
      setBase(j.baseUrl || window.location.origin);
      setReady(true);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [api]);
  useEffect(() => {
    if (initial) return;
    void load();
    try {
      setReduced(localStorage.getItem("bridge.motion") === "reduced");
      setSelected(localStorage.getItem("bridge.client") || "");
    } catch {}
  }, [load, initial]);
  useEffect(() => {
    if (!ready || initial) return;
    let source: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let lastMessage = Date.now();
    let active = true;
    const refresh = async () => {
      try {
        const j = await api("dashboard");
        if (active) {
          setData(j);
          setConnection("Live");
        }
      } catch {}
    };
    const stopPolling = () => {
      if (poll) {
        clearInterval(poll);
        poll = null;
      }
    };
    const open = () => {
      if (document.hidden) return;
      stopPolling();
      lastMessage = Date.now();
      source?.close();
      source = new EventSource("/api/dashboard/stream");
      source.onopen = () => setConnection("Live");
      source.onmessage = (e) => {
        lastMessage = Date.now();
        try {
          setData(JSON.parse(e.data));
          setConnection("Live");
        } catch {}
      };
      source.onerror = () => {
        if (!poll) setConnection("Reconnecting");
      };
    };
    const watchdog = setInterval(() => {
      if (document.hidden || poll) return;
      if (Date.now() - lastMessage > 15000) {
        source?.close();
        source = null;
        setConnection("Reconnecting");
        poll = setInterval(refresh, 4000);
        void refresh();
      }
    }, 5000);
    const visibility = () => {
      if (document.hidden) {
        source?.close();
        source = null;
        stopPolling();
      } else open();
    };
    open();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      clearInterval(watchdog);
      stopPolling();
      source?.close();
      source = null;
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [ready, initial]);
  useEffect(() => {
    if (!selected && data.clients.length)
      setSelected(online[0]?.id || data.clients[0].id);
    try {
      localStorage.setItem("bridge.client", selected);
    } catch {}
  }, [selected, data.clients.length, online.length]);
  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? "reduced" : "full";
    try {
      localStorage.setItem("bridge.motion", reduced ? "reduced" : "full");
    } catch {}
  }, [reduced]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  async function copy(value: string, id: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      setTimeout(() => setCopied(""), 1800);
    } catch {
      notify("Clipboard unavailable. Select the text and copy it.");
    }
  }
  async function action(body: any, id: string) {
    setBusy(id);
    try {
      await api("dashboard/action", body);
      setData(await api("dashboard"));
      return true;
    } catch (e) {
      notify((e as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  }
  const snippet = `getgenv().Uplink = {\n    url = ${JSON.stringify(base)},\n    token = ${JSON.stringify(token)},\n    autoReconnect = true\n}\nlocal u = getgenv().Uplink.url .. "/client.lua"\nlocal b\nlocal r = (syn and syn.request) or http_request or request or (fluxus and fluxus.request) or (http and http.request)\nif type(r) == "function" then\n    local ok, res = pcall(r, { Url = u, Method = "GET" })\n    if ok and type(res) == "table" and type(res.Body) == "string" then b = res.Body end\nend\nif not b then\n    local ok, res = pcall(function() return game:HttpGet(u) end)\n    if ok then b = res end\nend\nassert(type(b) == "string" and #b > 0, "[Uplink] could not download client.lua. If the error mentions CRYPT_E_REVOCATION_OFFLINE, open Windows Internet Options > Advanced and uncheck \\"Check for server certificate revocation\\", then run this again.")\nloadstring(b)()`;
  const agentLink = base + "/api/bridge?t=" + token;
  const agentInstructions = `${agentLink}\n\nPOST to /api/bridge using the same token.\nStart with {"action":"hello","name":"your name"}.\nRead the returned reference before submitting work.\nAsk me what to do before changing the game.`;
  const filtered = data.clients.filter((c) =>
    (c.name + " " + c.info.username + " " + c.info.experience)
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const eventList = (paused ? frozen : data.events).filter(
    (e) =>
      (!selected || e.clientId === selected || e.clientId === null) &&
      (eventFilter === "all" || e.kind === eventFilter),
  );
  function emptyState(kind: "clients" | "agents") {
    return (
      <div className="empty-state">
        {kind === "clients" ? <Monitor /> : <Link2 />}
        <h2>
          {kind === "clients" ? "No clients connected" : "No agents connected"}
        </h2>
        <p>
          {kind === "clients"
            ? "Run the setup snippet in Roblox."
            : "Give your agent a private connection link."}
        </p>
        <button
          className="button primary"
          onClick={() => setDialog(kind === "clients" ? "client" : "agent")}
        >
          {kind === "clients" ? <Plus /> : <Copy />}
          {kind === "clients" ? "Link client" : "Copy connection link"}
        </button>
      </div>
    );
  }
  function eventsView() {
    return (
      <>
        <div className="event-toolbar">
          <div className="select">
            <select
              aria-label="Filter events"
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
            >
              <option value="all">All events</option>
              <option value="watch">Watches</option>
              <option value="context">Context</option>
              <option value="error">Errors</option>
            </select>
            <ChevronDown />
          </div>
          <div className="row gap8">
            <span className="secondary text14">
              {paused ? "Paused" : "Live"}
            </span>
            <button
              className={"icon " + (paused ? "selected" : "")}
              aria-label={paused ? "Resume events" : "Pause events"}
              onClick={() => {
                if (!paused) setFrozen(data.events);
                setPaused(!paused);
              }}
            >
              {paused ? <Play /> : <Pause />}
            </button>
          </div>
        </div>
        {eventList.length ? (
          <div className="events">
            {eventList.map((e) => (
              <details className={"event event-" + e.kind} key={e.id}>
                <summary>
                  <span className="event-symbol">
                    {e.kind === "error" ? (
                      <X />
                    ) : e.kind === "watch" ? (
                      <Activity />
                    ) : (
                      <Link2 />
                    )}
                  </span>
                  <div>
                    <span className="event-name">
                      {e.kind === "client"
                        ? (e.data.name || "Client") + " connected"
                        : e.kind === "agent"
                          ? (e.data.name || "Agent") + " connected"
                          : e.kind === "watch"
                            ? e.data.property ||
                              e.data.change ||
                              "Instance changed"
                            : e.kind === "context"
                              ? "Context received"
                              : e.data.message || "Request failed"}
                    </span>
                    <small>
                      {new Date(e.created).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </small>
                  </div>
                  <ChevronDown />
                </summary>
                <pre>{stringify(e.data)}</pre>
              </details>
            ))}
          </div>
        ) : (
          <div className="section-empty">
            <Activity />
            <p>
              {eventFilter === "all" ? "No live events" : "No matching events"}
            </p>
          </div>
        )}
      </>
    );
  }
  function clientDetails(c: Client) {
    return (
      <section className="session-panel">
        <div className="session-head">
          <div className="client-heading">
            <div className="device-icon">
              <Monitor />
            </div>
            <div>
              <h2>{c.name}</h2>
              <span>{c.info.username ? "@" + c.info.username : ""}</span>
            </div>
          </div>
          <div className="row gap12">
            <span
              className={"connection-label " + (!c.online ? "offline" : "")}
            >
              {c.online ? <Link2 /> : <WifiOff />}
              {c.online ? "Connected" : c.disabled ? "Unlinked" : "Offline"}
            </span>
            <button
              className="icon destructive-hover"
              aria-label="Unlink selected client"
              title="Unlink client"
              onClick={() => setDialog("revoke")}
            >
              <Unplug />
            </button>
          </div>
        </div>
        <div className="session-meta">
          <div>
            <span>Experience</span>
            <strong>{c.info.experience || "Roblox"}</strong>
          </div>
          <div>
            <span>Runtime</span>
            <strong>{c.info.runtime || "Unknown"}</strong>
          </div>
          <div>
            <span>Executor</span>
            <strong>{c.info.executor || "Unknown"}</strong>
          </div>
        </div>
        <div className="section-nav">
          <div role="tablist" aria-label="Session details">
            {["Context", "Events"].map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                className={view === v ? "active" : ""}
                onClick={() => setView(v)}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            className="icon"
            aria-label="Copy current context"
            title="Copy context"
            onClick={() => void copy(stringify(c.context), "context")}
          >
            {copied === "context" ? <Check /> : <Copy />}
          </button>
        </div>
        <div className="session-content">
          {view === "Context" ? (
            <>
              <div className="context-toolbar">
                <span className="text14 secondary">
                  {c.online ? "Live snapshot" : "Last snapshot"}
                </span>
                <span className="text14 secondary">
                  Updated {since(c.seen)}
                </span>
              </div>
              {Object.keys(c.context).length ? (
                <ValueTree value={c.context} />
              ) : (
                <div className="section-empty">
                  <Monitor />
                  <p>
                    {c.online
                      ? "Waiting for the first snapshot"
                      : "Reconnect this client to receive context"}
                  </p>
                </div>
              )}
              <details className="capabilities">
                <summary>
                  Client capabilities
                  <ChevronDown />
                </summary>
                <dl>
                  {Object.entries(c.capabilities).map(([key, val]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>
                        {val ? <Check /> : <X />}
                        {val ? "Available" : "Unavailable"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            </>
          ) : (
            eventsView()
          )}
        </div>
        {active.length > 0 && (
          <div className="active-requests">
            <div className="section-caption">
              Active requests <span>{active.length}</span>
            </div>
            {active.map((r) => (
              <div className="active-request" key={r.id}>
                <Loader2 className={r.state === "running" ? "spin" : ""} />
                <div>
                  <strong>{r.label}</strong>
                  <span>
                    {r.state === "cancel_requested"
                      ? "Cancelling"
                      : r.state === "queued"
                        ? "Queued"
                        : "Running"}{" "}
                    · {since(r.created)}
                  </span>
                </div>
                <button
                  className="icon"
                  aria-label={"Cancel " + r.label}
                  disabled={r.state === "cancel_requested" || busy === r.id}
                  onClick={() =>
                    void action({ action: "cancel", id: r.id }, r.id)
                  }
                >
                  {busy === r.id ? <Loader2 className="spin" /> : <X />}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }
  return (
    <div className="shell">
      <header className="header">
        <nav aria-label="Main navigation">
          {["Sessions", "Agents", "Settings"].map((p) => (
            <button
              key={p}
              aria-current={page === p ? "page" : undefined}
              className={page === p ? "active" : ""}
              onClick={() => setPage(p)}
            >
              {p}
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <button
            className="button secondary-button"
            onClick={() => setDialog("agent")}
            disabled={!ready}
          >
            <Link2 />
            Connect agent
          </button>
          <button
            className="button primary"
            onClick={() => setDialog("client")}
            disabled={!ready}
          >
            <Plus />
            Link client
          </button>
        </div>
      </header>
      <main className="main">
        <div className="page-heading">
          <div className="row gap12">
            <h1>{page}</h1>
            {page === "Sessions" && (
              <span className="heading-count">{online.length} connected</span>
            )}
            {page === "Agents" && (
              <span className="heading-count">
                {activeAgents.length} connected
              </span>
            )}
          </div>
          <span className="live-label">
            <Activity />
            {connection}
          </span>
        </div>
        {loadError && (
          <div className="error-banner" role="alert">
            <span>{loadError}</span>
            <button className="quiet-button" onClick={() => void load()}>
              Retry
            </button>
          </div>
        )}
        {!ready && !loadError ? (
          <div className="loading">
            <Loader2 className="spin" />
            Loading sessions…
          </div>
        ) : page === "Sessions" ? (
          data.clients.length ? (
            <div className="sessions-layout">
              <div className="mobile-session-picker">
                <label htmlFor="mobile-client">Client</label>
                <div className="select">
                  <Monitor />
                  <select
                    id="mobile-client"
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    {data.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.info.experience || "Roblox"}
                        {c.online ? "" : " (offline)"}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </div>
              </div>
              <aside className="session-list">
                <label className="search">
                  <Search />
                  <input
                    aria-label="Find a client"
                    placeholder="Find a client"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      className="icon"
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                    >
                      <X />
                    </button>
                  )}
                </label>
                <div className="client-items">
                  {filtered.map((c) => (
                    <button
                      key={c.id}
                      className={
                        "client-item " + (selected === c.id ? "active" : "")
                      }
                      aria-pressed={selected === c.id}
                      onClick={() => setSelected(c.id)}
                    >
                      <div className="client-item-icon">
                        <Monitor />
                      </div>
                      <div>
                        <strong>{c.name}</strong>
                        <span>{c.info.experience || "Roblox"}</span>
                        <small>
                          {c.online
                            ? "Connected"
                            : c.disabled
                              ? "Unlinked"
                              : since(c.seen)}
                        </small>
                      </div>
                      {selected === c.id ? (
                        <span className="selection-check">
                          <Check />
                        </span>
                      ) : !c.online ? (
                        <WifiOff className="client-offline" />
                      ) : null}
                    </button>
                  ))}
                </div>
                {!filtered.length && (
                  <p className="list-empty">No matching clients</p>
                )}
                <button
                  className="add-client"
                  onClick={() => setDialog("client")}
                >
                  <Plus />
                  Link another client
                </button>
              </aside>
              {client ? (
                clientDetails(client)
              ) : (
                <div className="session-panel">
                  <div className="section-empty">
                    <Monitor />
                    <p>Select a client</p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="surface large-empty">{emptyState("clients")}</div>
          )
        ) : page === "Agents" ? (
          <div className="agents-layout">
            <section className="surface agents-surface">
              {data.agents.length ? (
                <>
                  <div className="surface-heading">
                    <h2>Connections</h2>
                    <button
                      className="button secondary-button"
                      onClick={() => setDialog("agent")}
                    >
                      <Copy />
                      Copy link
                    </button>
                  </div>
                  <div className="agent-list">
                    {data.agents.map((a) => (
                      <div className="agent-item" key={a.id}>
                        <div className="device-icon">
                          <Link2 />
                        </div>
                        <div>
                          <h3>{a.name}</h3>
                          <span>{a.version || "Agent"}</span>
                        </div>
                        <span className="agent-presence">
                          {a.online ? "Connected" : since(a.seen)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                emptyState("agents")
              )}
            </section>
            <section className="surface connection-reference">
              <h2>Connection</h2>
              <div className="reference-row">
                <span>Endpoint</span>
                <code>/api/bridge</code>
              </div>
              <div className="reference-row">
                <span>Protocol</span>
                <code>uplink/3</code>
              </div>
              <div className="reference-row">
                <span>Authentication</span>
                <span>Private token</span>
              </div>
              <details>
                <summary>
                  Request format
                  <ChevronDown />
                </summary>
                <pre>{stringify({ action: "hello", name: "My agent" })}</pre>
              </details>
              <button
                className="button secondary-button"
                onClick={() => setDialog("agent")}
              >
                <Link2 />
                Connection link
              </button>
            </section>
          </div>
        ) : (
          <div className="settings-layout">
            <section className="surface settings-section">
              <h2>Interface</h2>
              <div className="setting">
                <div>
                  <h3>Reduced motion</h3>
                  <span>Limit transitions.</span>
                </div>
                <button
                  className={"switch " + (reduced ? "on" : "")}
                  role="switch"
                  aria-label="Reduced motion"
                  aria-checked={reduced}
                  onClick={() => setReduced(!reduced)}
                >
                  <span />
                </button>
              </div>
            </section>
            <section className="surface settings-section">
              <h2>Access</h2>
              <div className="setting">
                <div>
                  <h3>Agent connection</h3>
                  <span>Copy a private connection link.</span>
                </div>
                <button
                  className="icon"
                  aria-label="Open agent connection"
                  onClick={() => setDialog("agent")}
                >
                  <Link2 />
                </button>
              </div>
              <div className="setting">
                <div>
                  <h3>Dashboard session</h3>
                </div>
                <button
                  className="button secondary-button"
                  onClick={async () => {
                    try {
                      await api("auth/logout", {});
                      window.location.assign("/login");
                    } catch (e) {
                      notify((e as Error).message);
                    }
                  }}
                >
                  <LogOut />
                  Sign out
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
      {dialog === "client" && (
        <Dialog title="Link client" onClose={() => setDialog(null)}>
          <p className="dialog-description">
            Run this snippet in your Roblox executor.
          </p>
          <div className="code-panel">
            <div className="code-label">
              <span>Luau</span>
              <button
                className="icon"
                aria-label="Copy client snippet"
                onClick={() => void copy(snippet, "client")}
              >
                {copied === "client" ? <Check /> : <Copy />}
              </button>
            </div>
            <pre tabIndex={0}>{snippet.replace(token, "<private token>")}</pre>
          </div>
          <div className="dialog-footer">
            <span className="text14 secondary">
              Includes your private token.
            </span>
            <button
              className="button primary"
              onClick={() => void copy(snippet, "client")}
            >
              {copied === "client" ? <Check /> : <Copy />}
              {copied === "client" ? "Copied" : "Copy snippet"}
            </button>
          </div>
        </Dialog>
      )}
      {dialog === "agent" && (
        <Dialog title="Connect agent" onClose={() => setDialog(null)}>
          <p className="dialog-description">Send this link to your agent.</p>
          <div className="connection-link">
            <code>
              {base}/api/bridge?t=<span>••••••••</span>
            </code>
            <button
              className="icon"
              aria-label="Copy private connection link"
              onClick={() => void copy(agentLink, "agent")}
            >
              {copied === "agent" ? <Check /> : <Copy />}
            </button>
          </div>
          <details className="agent-details" open>
            <summary>
              Agent instructions
              <ChevronDown />
            </summary>
            <pre>{agentInstructions.replace(token, "<private token>")}</pre>
          </details>
          <div className="dialog-footer">
            <span className="text14 secondary">Keep this link private.</span>
            <button
              className="button primary"
              onClick={() => void copy(agentInstructions, "agent")}
            >
              {copied === "agent" ? <Check /> : <Copy />}
              {copied === "agent" ? "Copied" : "Copy instructions"}
            </button>
          </div>
        </Dialog>
      )}
      {dialog === "revoke" && client && (
        <Dialog title="Unlink client?" onClose={() => setDialog(null)}>
          <p className="dialog-description">
            {client.name} will need a new setup snippet to reconnect.
          </p>
          <div className="dialog-footer">
            <button
              className="button secondary-button"
              onClick={() => setDialog(null)}
            >
              Keep connected
            </button>
            <button
              className="button danger"
              disabled={busy === "revoke"}
              onClick={async () => {
                if (
                  await action(
                    { action: "revoke", clientId: client.id },
                    "revoke",
                  )
                )
                  setDialog(null);
              }}
            >
              {busy === "revoke" ? <Loader2 className="spin" /> : <Unplug />}
              Unlink client
            </button>
          </div>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button
            className="icon"
            aria-label="Dismiss"
            onClick={() => setToast("")}
          >
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
