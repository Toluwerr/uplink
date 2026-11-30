export const schemaSql = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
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
CREATE TABLE IF NOT EXISTS bridge_script_tokens (token TEXT PRIMARY KEY, workspace TEXT NOT NULL, agentId TEXT NOT NULL, clientId TEXT NOT NULL, parent TEXT NOT NULL, remaining INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS bridge_script_parent ON bridge_script_tokens(parent);
CREATE TABLE IF NOT EXISTS bridge_native_hosts (workspace TEXT NOT NULL, client_id TEXT NOT NULL, epoch TEXT NOT NULL, host_id TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY(workspace,client_id));
CREATE TABLE IF NOT EXISTS bridge_eval_options (request_id TEXT PRIMARY KEY, tool_id TEXT NOT NULL, lane TEXT NOT NULL, options TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS bridge_eval_parent ON bridge_eval_options(tool_id);
CREATE TABLE IF NOT EXISTS bridge_tool_calls (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, agent_id TEXT NOT NULL, client_id TEXT, tool TEXT NOT NULL, input TEXT NOT NULL, state TEXT NOT NULL, request_key TEXT, fingerprint TEXT NOT NULL, created INTEGER NOT NULL, deadline INTEGER NOT NULL, finished INTEGER, runtime TEXT NOT NULL, epochs TEXT NOT NULL, heartbeat INTEGER NOT NULL, parent TEXT, result TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS bridge_tool_replay ON bridge_tool_calls(workspace,request_key) WHERE request_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS bridge_tool_scope ON bridge_tool_calls(workspace,state);
CREATE INDEX IF NOT EXISTS bridge_tool_parent ON bridge_tool_calls(workspace,parent);
CREATE TABLE IF NOT EXISTS bridge_tool_sessions (workspace TEXT NOT NULL, agent_id TEXT NOT NULL, selection TEXT NOT NULL, PRIMARY KEY(workspace,agent_id));
CREATE TABLE IF NOT EXISTS bridge_playbooks (workspace TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(workspace,name));
CREATE TABLE IF NOT EXISTS bridge_tool_traces (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, session_id TEXT NOT NULL, label TEXT NOT NULL, record TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS bridge_trace_scope ON bridge_tool_traces(workspace,session_id,id);
`;

