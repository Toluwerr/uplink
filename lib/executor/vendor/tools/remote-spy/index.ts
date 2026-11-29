import type { Tool } from "../../application/tool/tool";

import listRemotes from "./list-remotes";
import getRemoteSignature from "./get-remote-signature";
import monitorRemote from "./monitor-remote";
import traceRemoteTraffic from "./trace-remote-traffic";
import inspectCallbacks from "./inspect-callbacks";
import ensureRemoteSpy from "./ensure-remote-spy";
import getRemoteSpyLogs from "./get-remote-spy-logs";
import clearRemoteSpyLogs from "./clear-remote-spy-logs";
import blockRemote from "./block-remote";
import ignoreRemote from "./ignore-remote";
import remoteSpy from "./remote-spy";
import configureRemoteSpy from "./configure-remote-spy";

/** Static inspection plus selectable spy capture and control tools. */
export const remoteSpyTools: Tool[] = [
  listRemotes,
  getRemoteSignature,
  monitorRemote,
  traceRemoteTraffic,
  inspectCallbacks,
  ensureRemoteSpy,
  getRemoteSpyLogs,
  clearRemoteSpyLogs,
  blockRemote,
  ignoreRemote,
  remoteSpy,
  configureRemoteSpy,
];
