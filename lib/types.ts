export type Client = {
  id: string;
  name: string;
  info: Record<string, any>;
  context: Record<string, any>;
  capabilities: Record<string, any>;
  seen: number;
  created: number;
  online: boolean;
  disabled: boolean;
};
export type Agent = {
  id: string;
  name: string;
  version: string;
  seen: number;
  online: boolean;
};
export type RequestRun = {
  id: string;
  clientId: string;
  agentId: string | null;
  state: string;
  created: number;
  started: number | null;
  finished: number | null;
  result: any;
  label: string;
};
export type BridgeEvent = {
  id: number;
  clientId: string | null;
  kind: string;
  data: any;
  created: number;
};
export type Dashboard = {
  clients: Client[];
  agents: Agent[];
  active: RequestRun[];
  events: BridgeEvent[];
  revision: string;
};
