export const schemaSql = `
CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, owner TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bridge_clients (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, epoch TEXT NOT NULL, name TEXT NOT NULL, info TEXT NOT NULL, context TEXT NOT NULL DEFAULT '{}', capabilities TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL, disabled INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS bridge_client_scope ON bridge_clients(workspace,seen);
CREATE TABLE IF NOT EXISTS bridge_agents (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bridge_requests (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, client_id TEXT NOT NULL, epoch TEXT NOT NULL, agent_id TEXT, label TEXT NOT NULL, code TEXT NOT NULL, state TEXT NOT NULL, request_key TEXT, fingerprint TEXT NOT NULL, lease TEXT, result TEXT, created INTEGER NOT NULL, started INTEGER, finished INTEGER, deadline INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS bridge_request_scope ON bridge_requests(workspace,created);
CREATE INDEX IF NOT EXISTS bridge_request_client ON bridge_requests(client_id,state);
CREATE UNIQUE INDEX IF NOT EXISTS bridge_request_replay ON bridge_requests(workspace,request_key) WHERE request_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS bridge_events (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, client_id TEXT, kind TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS bridge_event_scope ON bridge_events(workspace,id);
`;
