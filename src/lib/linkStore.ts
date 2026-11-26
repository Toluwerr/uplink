// Uplink link store: sessions, commands, events, activity, agent presence.
// globalThis singleton so every route handler shares one brain across hot reloads.

import {
  AGENT_TTL_MS,
  ONLINE_SEC,
  STALE_REMOVE_SEC,
  ENQUEUE_WINDOW_SEC,
  MAX_ACTIVITY,
  MAX_CMDS,
  MAX_EVENTS,
  MAX_TRAFFIC,
  SYSTEM_TEXT,
  DAEMON_SOURCE,
  DAEMON_NOTE,
  quickstartText,
  executorSnippet,
} from "./linkConfig";
import { isMaster } from "./linkAuth";
import { detectAi, AiIdentity } from "./aiDetect";
import { peekGameName, warmGameName } from "./robloxAssets";
import { TOOL_GROUPS, TOOLS } from "./bridgeTools";
import { mcpStore } from "./mcp/store";

export type HelloPayload = {
  sid?: string;
  placeId?: number;
  placeName?: string;
  universeId?: number;
  publicName?: string | null;
  jobId?: string;
  player?: string;
  userId?: number;
  displayName?: string;
  executor?: string;
  transport?: string;
};

export type Session = {
  sid: string;
  owner: string;
  placeId: number;
  placeName: string;
  universeId: number | null;
  publicName: string | null;
  jobId: string;
  player: string;
  userId: number | null;
  displayName: string;
  executor: string;
  transport: string;
  startedAt: number;
  lastSeen: number;
  heartbeats: number;
  cmdsDone: number;
  lastState: Record<string, unknown> | null;
  gameName?: string | null;
};

export type Cmd = {
  id: number;
  owner: string;
  code: string;
  targetSid: string;
  by: string;
  queuedAt: number;
  status: "queued" | "sent" | "done";
  sentAt: number | null;
  ok: boolean | null;
  value: string | null;
  errorText: string | null;
  doneAt: number | null;
};

export type Evt = {
  id: number;
  t: number;
  owner: string;
  sid: string;
  kind: string;
  data: unknown;
};

export type Activity = {
  id: string;
  kind: "connect" | "tool";
  label: string;
  status: "ok" | "error" | "running";
  detail: string;
  t: number;
  ms?: number;
  owner: string;
};

export type Agent = {
  ai: string;
  label: string;
  model: string | null;
  connectedAt: number;
  lastSeen: number;
};

export type RemoteCall = {
  t: number;
  remote: string;
  method: string;
  args: unknown;
  src: string | null;
};

function stringifyValue(v: unknown): string {
  if (typeof v === "string") return v;
  if (v === undefined) return "null";
  return JSON.stringify(v) ?? "null";
}

function placeLabel(s: Session): string {
  const name = s.gameName ?? s.publicName ?? s.placeName ?? "unknown";
  return s.placeId > 0 ? `${name} (${s.placeId})` : name;
}

class LinkStore {
  sessions = new Map<string, Session>();
  cmds: Cmd[] = [];
  events: Evt[] = [];
  activity: Activity[] = [];
  agents = new Map<string, Agent>();
  traffic = new Map<string, { counts: Record<string, number>; calls: RemoteCall[] }>();
  private cmdSeq = 0;
  private evtSeq = 0;
  private actSeq = 0;

  // ---------- gc ----------

  sweep(): void {
    const now = Date.now();
    for (const [sid, s] of this.sessions) {
      const silentMs = now - s.lastSeen;
      if (silentMs > STALE_REMOVE_SEC * 1000) {
        this.sessions.delete(sid);
        this.pushEvent(sid, s.owner, "server",
          `removed stale session ${s.player} (${Math.round(silentMs / 1000)}s silent)`);
      }
    }
  }

  private pushEvent(sid: string, owner: string, kind: string, data: unknown): void {
    this.events.push({ id: ++this.evtSeq, t: Date.now(), owner, sid, kind, data });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  pushActivity(owner: string, a: { id?: string; kind: "connect" | "tool"; label: string; status: "ok" | "error" | "running"; detail: string; t?: number; ms?: number }): void {
    this.activity.push({
      id: a.id ?? `a-${++this.actSeq}`,
      kind: a.kind,
      label: a.label,
      status: a.status,
      detail: a.detail,
      ms: a.ms,
      t: a.t ?? Date.now(),
      owner,
    });
    if (this.activity.length > MAX_ACTIVITY)
      this.activity.splice(0, this.activity.length - MAX_ACTIVITY);
  }

  patchActivity(id: string, status: "ok" | "error", ms: number, detail: string): void {
    const a = this.activity.find((x) => x.id === id);
    if (a) {
      a.status = status;
      a.ms = ms;
      a.detail = detail;
    }
  }

  // ---------- daemon protocol ----------

  hello(token: string, p: HelloPayload): { ok: boolean; fresh: boolean } {
    this.sweep();
    const sid = String(p.sid || "");
    if (!sid) return { ok: false, fresh: false };
    const existing = this.sessions.get(sid);
    const now = Date.now();
    const session: Session = existing
      ? {
          ...existing,
          owner: token,
          placeId: Number(p.placeId || 0),
          placeName: String(p.placeName ?? existing.placeName ?? ""),
          universeId: p.universeId != null ? Number(p.universeId) : existing.universeId,
          publicName: p.publicName != null ? String(p.publicName) : existing.publicName,
          jobId: String(p.jobId ?? existing.jobId ?? ""),
          player: String(p.player ?? existing.player ?? ""),
          userId: p.userId != null ? Number(p.userId) : existing.userId,
          displayName: String(p.displayName ?? existing.displayName ?? ""),
          executor: String(p.executor ?? existing.executor ?? ""),
          transport: String(p.transport ?? existing.transport ?? ""),
          lastSeen: now,
        }
      : {
          sid,
          owner: token,
          placeId: Number(p.placeId || 0),
          placeName: String(p.placeName ?? ""),
          universeId: p.universeId != null ? Number(p.universeId) : null,
          publicName: p.publicName != null ? String(p.publicName) : null,
          jobId: String(p.jobId ?? ""),
          player: String(p.player ?? ""),
          userId: p.userId != null ? Number(p.userId) : null,
          displayName: String(p.displayName ?? ""),
          executor: String(p.executor ?? ""),
          transport: String(p.transport ?? ""),
          startedAt: now,
          lastSeen: now,
          heartbeats: 0,
          cmdsDone: 0,
          lastState: null,
        };
    this.sessions.set(sid, session);
    this.pushEvent(sid, token, "session",
      `${session.player} connected from ${session.placeName} (${session.executor})`);
    // opportunistic name warm (non-blocking)
    void warmGameName(session.placeId, session.universeId, session.publicName).then(
      (name) => {
        if (name) {
          const s = this.sessions.get(sid);
          if (s) s.gameName = name;
        }
      },
      () => undefined,
    );
    return { ok: true, fresh: !existing };
  }

  postEvent(
    token: string,
    body: { sid?: string; events?: Array<{ t?: number; kind?: string; data?: unknown }>; state?: Record<string, unknown> },
  ): { ok: boolean } {
    this.sweep();
    const sid = String(body.sid || "");
    const s = this.sessions.get(sid);
    if (!s || !(s.owner === token || isMaster(token))) return { ok: false };
    const now = Date.now();
    s.lastSeen = now;
    s.heartbeats += 1;
    if (body.state && typeof body.state === "object") {
      s.lastState = { ...(s.lastState ?? {}), ...body.state };
    }
    if (Array.isArray(body.events)) {
      const bucket = this.traffic.get(token) ?? { counts: {}, calls: [] };
      let trafficDirty = false;
      for (const ev of body.events) {
        if (!ev || typeof ev !== "object") continue;
        const kind = String(ev.kind ?? "log");
        if (kind === "remote" && ev.data && typeof ev.data === "object") {
          const d = ev.data as Record<string, unknown>;
          const remote = String(d.remote ?? "?");
          bucket.counts[remote] = (bucket.counts[remote] ?? 0) + 1;
          bucket.calls.push({
            t: Number(ev.t ?? now),
            remote,
            method: String(d.method ?? ""),
            args: d.args ?? null,
            src: d.src != null ? String(d.src) : null,
          });
          if (bucket.calls.length > MAX_TRAFFIC)
            bucket.calls.splice(0, bucket.calls.length - MAX_TRAFFIC);
          trafficDirty = true;
        } else {
          this.pushEvent(sid, s.owner, kind, ev.data ?? null);
        }
      }
      if (trafficDirty) this.traffic.set(token, bucket);
    }
    return { ok: true };
  }

  /**
   * Daemon cmd poll. FIX (drop bug): a poll IS presence - it refreshes lastSeen
   * so a client that is actively polling never looks disconnected, and tool
   * calls never bounce with a false 409 while the daemon is right there.
   */
  takeCmd(token: string, sid: string): string | null {
    this.sweep();
    const s = this.sessions.get(sid);
    if (!s || !(s.owner === token || isMaster(token))) return null;
    s.lastSeen = Date.now(); // presence: the client is demonstrably alive
    const cmd = this.cmds.find((c) => c.targetSid === sid && c.status === "queued");
    if (!cmd) return null;
    cmd.status = "sent";
    cmd.sentAt = Date.now();
    return `${cmd.id}\n${cmd.code}`;
  }

  postResult(
    token: string,
    body: { sid?: string; id?: number; ok?: boolean; value?: unknown; error?: unknown },
  ): { ok: boolean } {
    const sid = String(body.sid || "");
    const id = Number(body.id || 0);
    const s = this.sessions.get(sid);
    if (!s || !(s.owner === token || isMaster(token))) return { ok: false };
    const cmd = this.cmds.find((c) => c.id === id && c.targetSid === sid);
    if (!cmd || cmd.status === "done") return { ok: false };
    cmd.status = "done";
    cmd.doneAt = Date.now();
    cmd.ok = body.ok === true;
    if (cmd.ok) {
      cmd.value = stringifyValue(body.value);
      cmd.errorText = null;
    } else {
      cmd.value = null;
      cmd.errorText = String(body.error ?? "error").slice(0, 300);
    }
    s.lastSeen = Date.now();
    s.heartbeats += 1;
    s.cmdsDone += 1;
    return { ok: true };
  }

  getCmd(id: number): Cmd | undefined {
    return this.cmds.find((c) => c.id === id);
  }

  /**
   * Enqueue a client tool command for the caller's namespace.
   * FIX (drop bug): the gate used to be the 10s Live flag, which produced false
   * 409s whenever a heartbeat gap crossed 10s while the daemon kept polling.
   * Now any session seen (poll or beat) within ENQUEUE_WINDOW_SEC is reachable.
   */
  enqueue(token: string, toolName: string, code: string, explicitSid?: string): Cmd | null {
    this.sweep();
    const now = Date.now();
    let candidates: Session[];
    if (explicitSid) {
      if (!isMaster(token)) return null; // sid targeting is master-only
      const s = this.sessions.get(explicitSid);
      candidates = s ? [s] : [];
    } else {
      candidates = [...this.sessions.values()].filter((s) => s.owner === token);
    }
    const reachable = candidates
      .filter((s) => now - s.lastSeen <= ENQUEUE_WINDOW_SEC * 1000)
      .sort((a, b) => b.lastSeen - a.lastSeen);
    const target = reachable[0];
    if (!target) return null;
    const cmd: Cmd = {
      id: ++this.cmdSeq,
      owner: token,
      code,
      targetSid: target.sid,
      by: `tool:${toolName}(agent)`,
      queuedAt: now,
      status: "queued",
      sentAt: null,
      ok: null,
      value: null,
      errorText: null,
      doneAt: null,
    };
    this.cmds.push(cmd);
    if (this.cmds.length > MAX_CMDS) this.cmds.splice(0, this.cmds.length - MAX_CMDS);
    return cmd;
  }

  // ---------- agent presence ----------

  private agentFor(token: string): Agent | null {
    const a = this.agents.get(token);
    if (!a) return null;
    if (Date.now() - a.lastSeen > AGENT_TTL_MS) return null;
    return a;
  }

  agentConnect(token: string, ua: string | null, model: string | null): {
    ok: boolean; connected: boolean; ai: string; label: string; model: string | null; ttlMs: number;
  } {
    const id: AiIdentity = detectAi(ua, model);
    const now = Date.now();
    const prev = this.agents.get(token);
    const sameAi = prev && now - prev.lastSeen <= AGENT_TTL_MS && prev.ai === id.ai;
    const agent: Agent = {
      ai: id.ai,
      label: id.label,
      model: model && model.trim().length > 0 ? model : null,
      connectedAt: sameAi ? prev!.connectedAt : now,
      lastSeen: now,
    };
    this.agents.set(token, agent);
    this.pushActivity(token, {
      kind: "connect",
      label: id.label,
      status: "ok",
      detail: agent.model ? `connected: ${agent.model}` : "connected",
    });
    return {
      ok: true,
      connected: true,
      ai: id.ai,
      label: id.label,
      model: agent.model,
      ttlMs: AGENT_TTL_MS,
    };
  }

  /** Every tool call refreshes the agent; auto-connects silently-detected agents. */
  agentTouch(token: string, ua: string | null): void {
    const now = Date.now();
    const prev = this.agents.get(token);
    if (prev && now - prev.lastSeen <= AGENT_TTL_MS) {
      prev.lastSeen = now;
      // generic upgrade: we learned which AI it is
      if (prev.ai === "generic") {
        const id = detectAi(ua, null);
        if (id.ai !== "generic") {
          prev.ai = id.ai;
          prev.label = id.label;
        }
      }
      return;
    }
    // absent (or expired): auto-connect, log the connect activity
    const id = detectAi(ua, null);
    this.agents.set(token, {
      ai: id.ai,
      label: id.label,
      model: null,
      connectedAt: now,
      lastSeen: now,
    });
    this.pushActivity(token, {
      kind: "connect",
      label: id.label,
      status: "ok",
      detail: "connected",
    });
  }

  // ---------- MCP additions (additive; REST behavior above is untouched) ----------

  /**
   * Namespace-scoped enqueue for the MCP integration: an explicit sid may be
   * targeted only when the session belongs to that same namespace (unlike the
   * REST path, which restricts sid targeting to the master token).
   */
  enqueueForOwner(
    owner: string,
    toolName: string,
    code: string,
    explicitSid?: string,
  ): Cmd | null {
    this.sweep();
    const now = Date.now();
    let candidates: Session[];
    if (explicitSid) {
      const s = this.sessions.get(explicitSid);
      // strict ownership: the namespace can only ever reach its own sessions
      if (!s || s.owner !== owner) return null;
      candidates = [s];
    } else {
      candidates = [...this.sessions.values()].filter((s) => s.owner === owner);
    }
    const reachable = candidates
      .filter((s) => now - s.lastSeen <= ENQUEUE_WINDOW_SEC * 1000)
      .sort((a, b) => b.lastSeen - a.lastSeen);
    const target = reachable[0];
    if (!target) return null;
    const cmd: Cmd = {
      id: ++this.cmdSeq,
      owner,
      code,
      targetSid: target.sid,
      by: `tool:${toolName}(mcp)`,
      queuedAt: now,
      status: "queued",
      sentAt: null,
      ok: null,
      value: null,
      errorText: null,
      doneAt: null,
    };
    this.cmds.push(cmd);
    if (this.cmds.length > MAX_CMDS) this.cmds.splice(0, this.cmds.length - MAX_CMDS);
    return cmd;
  }

  /** Detailed live status of one session, namespace-scoped (master sees all). */
  sessionStatusFor(token: string, sid: string): Record<string, unknown> | null {
    this.sweep();
    const s = this.sessions.get(sid);
    if (!s) return null;
    if (!(s.owner === token || isMaster(token))) return null;
    const now = Date.now();
    const g = peekGameName(s.placeId, s.universeId, s.publicName);
    if (g && s.gameName !== g) s.gameName = g;
    return {
      sid: s.sid,
      player: s.player,
      placeId: s.placeId,
      placeName: s.placeName,
      universeId: s.universeId,
      gameName: s.gameName ?? s.publicName ?? s.placeName,
      executor: s.executor,
      transport: s.transport,
      jobId: s.jobId,
      startedAt: s.startedAt,
      lastSeen: s.lastSeen,
      online: now - s.lastSeen <= ONLINE_SEC * 1000,
      ageSec: Math.round((now - s.lastSeen) / 1000),
      uptimeSec: Math.max(0, Math.round((now - s.startedAt) / 1000)),
      heartbeats: s.heartbeats,
      cmdsDone: s.cmdsDone,
      lastState: s.lastState,
    };
  }

  // ---------- reads ----------

  private visibleSessions(token: string): Session[] {
    return [...this.sessions.values()]
      .filter((s) => isMaster(token) || s.owner === token)
      .sort((a, b) => b.lastSeen - a.lastSeen);
  }

  stateFor(token: string, scope: "owner" | "user"): Record<string, unknown> {
    this.sweep();
    const now = Date.now();
    const sessions = this.visibleSessions(token).map((s) => {
      const g = peekGameName(s.placeId, s.universeId, s.publicName);
      if (g && s.gameName !== g) s.gameName = g;
      return {
        sid: s.sid,
        owner: s.owner,
        placeId: s.placeId,
        placeName: s.placeName,
        universeId: s.universeId,
        publicName: s.publicName,
        jobId: s.jobId,
        player: s.player,
        userId: s.userId,
        displayName: s.displayName,
        executor: s.executor,
        transport: s.transport,
        startedAt: s.startedAt,
        lastSeen: s.lastSeen,
        heartbeats: s.heartbeats,
        cmdsDone: s.cmdsDone,
        lastState: s.lastState,
        mine: s.owner === token,
        online: now - s.lastSeen <= ONLINE_SEC * 1000,
        ageSec: Math.round((now - s.lastSeen) / 1000),
        gameName: s.gameName ?? null,
      };
    });
    const cmds = this.cmds.filter((c) => isMaster(token) || c.owner === token);
    const events = this.events.filter((e) => isMaster(token) || e.owner === token);
    const activity = this.activity.filter((a) => isMaster(token) || a.owner === token);
    const agent = this.agentFor(token);
    return {
      now,
      scope,
      sessions,
      cmds,
      events,
      queued: cmds.filter((c) => c.status === "queued").length,
      agent: agent
        ? {
            connected: true,
            ai: agent.ai,
            label: agent.label,
            model: agent.model,
            sinceSec: Math.round((now - agent.connectedAt) / 1000),
          }
        : { connected: false, ai: null, label: null, model: null, sinceSec: 0 },
      activity,
      mcp: mcpStore.statusFor(token, scope === "owner"),
    };
  }

  listSessionsValue(token: string): Record<string, unknown> {
    this.sweep();
    const now = Date.now();
    const sessions = this.visibleSessions(token).map((s) => ({
      sid: s.sid,
      player: s.player,
      place: placeLabel(s),
      executor: s.executor,
      online: now - s.lastSeen <= ONLINE_SEC * 1000,
      mine: s.owner === token,
      uptimeSec: Math.max(0, Math.round((now - s.startedAt) / 1000)),
      lastState: s.lastState,
    }));
    return { sessions };
  }

  trafficValue(token: string, _args: Record<string, unknown>): Record<string, unknown> {
    // NOTE: byte-compatible with the live bridge - the remote/method/limit
    // params are documented but the live implementation returns the full set.
    this.sweep();
    const bucket = this.traffic.get(token) ?? { counts: {}, calls: [] };
    const calls = [...bucket.calls].sort((a, b) => a.t - b.t);
    return { counts: bucket.counts, calls };
  }

  briefFor(token: string, scope: "owner" | "user", origin: string): Record<string, unknown> {
    this.sweep();
    const now = Date.now();
    const sessions = this.visibleSessions(token);
    return {
      ok: true,
      generatedAt: new Date().toISOString(),
      system: SYSTEM_TEXT,
      bridge: {
        url: origin,
        token,
        scope,
        auth: `pass the token as ?t=${token} or header x-link-token: ${token}`,
      },
      quickstart: quickstartText(origin, token),
      daemon: {
        source: DAEMON_SOURCE,
        executorSnippet: executorSnippet(origin, token),
        note: DAEMON_NOTE,
      },
      tools: {
        count: TOOLS.length,
        byGroup: TOOL_GROUPS.map((g) => ({
          group: g.name,
          label: g.label,
          tools: TOOLS.filter((t) => t.group === g.name).map((t) => t.name),
        })),
      },
      live: {
        online: sessions.filter((s) => now - s.lastSeen <= ONLINE_SEC * 1000).length,
        sessions: sessions.map((s) => ({
          sid: s.sid,
          namespace: s.owner,
          player: s.player,
          place: placeLabel(s),
          executor: s.executor,
          online: now - s.lastSeen <= ONLINE_SEC * 1000,
          lastSeenAgeSec: Math.round((now - s.lastSeen) / 1000),
        })),
      },
    };
  }
}

const g = globalThis as unknown as { __uplinkStore?: LinkStore };
export const store: LinkStore = g.__uplinkStore ?? (g.__uplinkStore = new LinkStore());
