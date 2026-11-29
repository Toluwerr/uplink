import { database as db } from "../db";
import type {
  SavedScriptsStore,
  SavedScript,
} from "./vendor/application/ports/saved-scripts";
import type {
  SessionLogger,
  SessionTraceRecord,
} from "./vendor/application/ports/session-logger";

export function playbookStore(workspace: string): SavedScriptsStore {
  return {
    async save(script) {
      if (
        !script.name ||
        script.name.length > 180 ||
        script.source.length > 100000
      )
        throw new Error("Playbook exceeds name/source limits");
      const old = await this.get(script.name);
      const value: SavedScript = {
        ...script,
        createdAt: old?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
      };
      await db
        .prepare(
          "INSERT INTO bridge_playbooks(workspace,name,data) VALUES(?,?,?) ON CONFLICT(workspace,name) DO UPDATE SET data=excluded.data",
        )
        .bind(workspace, value.name, JSON.stringify(value))
        .run();
      return value;
    },
    async get(name) {
      const row = await db
        .prepare(
          "SELECT data FROM bridge_playbooks WHERE workspace=? AND name=?",
        )
        .bind(workspace, name)
        .first<any>();
      return row ? JSON.parse(row.data) : null;
    },
    async list(filter) {
      const rows = await db
        .prepare(
          "SELECT data FROM bridge_playbooks WHERE workspace=? LIMIT 1000",
        )
        .bind(workspace)
        .all<any>();
      return rows.results
        .map((r) => JSON.parse(r.data) as SavedScript)
        .filter((s) => !filter?.tag || s.tags?.includes(filter.tag))
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    },
    async delete(name) {
      const row = await db
        .prepare(
          "DELETE FROM bridge_playbooks WHERE workspace=? AND name=? RETURNING name",
        )
        .bind(workspace, name)
        .first();
      return !!row;
    },
  };
}

export function traceStore(workspace: string): SessionLogger {
  return {
    append(record: SessionTraceRecord, label: string) {
      // SQLite's synchronous driver commits before the promise resolves; a trace failure must not repeat a tool.
      void db
        .prepare(
          "INSERT INTO bridge_tool_traces(workspace,session_id,label,record,created) VALUES(?,?,?,?,?)",
        )
        .bind(
          workspace,
          record.sessionId,
          label,
          JSON.stringify(record),
          record.at,
        )
        .run()
        .catch(() => {});
      void db
        .prepare(
          "DELETE FROM bridge_tool_traces WHERE workspace=? AND id NOT IN (SELECT id FROM bridge_tool_traces WHERE workspace=? ORDER BY id DESC LIMIT 5000)",
        )
        .bind(workspace, workspace)
        .run()
        .catch(() => {});
    },
    async list() {
      const rows = await db
        .prepare(
          "SELECT session_id,label,min(created) AS first,max(created) AS last,count(*) AS count,sum(length(record)) AS bytes FROM bridge_tool_traces WHERE workspace=? GROUP BY session_id ORDER BY last DESC",
        )
        .bind(workspace)
        .all<any>();
      return rows.results.map((r) => ({
        sessionId: r.session_id,
        sessionLabel: r.label,
        startedAt: r.first,
        endedAt: r.last,
        count: r.count,
        bytes: r.bytes,
      }));
    },
    async read(sessionId, opts) {
      const rows = await db
        .prepare(
          "SELECT id,record FROM bridge_tool_traces WHERE workspace=? AND session_id=? ORDER BY id LIMIT 5000",
        )
        .bind(workspace, sessionId)
        .all<any>();
      return rows.results
        .map(
          (r) => ({ ...JSON.parse(r.record), seq: r.id }) as SessionTraceRecord,
        )
        .filter(
          (r) =>
            (opts?.from === undefined || r.seq >= opts.from) &&
            (opts?.to === undefined || r.seq <= opts.to),
        );
    },
  };
}
