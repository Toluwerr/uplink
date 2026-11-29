import type { Tool } from "../../application/tool/tool";

import listSignalConnections from "./list-signal-connections";
import getConnectionInfo from "./get-connection-info";
import getSignalArguments from "./get-signal-arguments";
import countSignalConnections from "./count-signal-connections";
import getConnectionConstants from "./get-connection-constants";
import getSignalArgumentsInfo from "./get-signal-arguments-info";
import replicateSignal from "./replicate-signal";
import findInstancesWithConnections from "./find-instances-with-connections";
import getConnectionUpvalues from "./get-connection-upvalues";
import canSignalReplicate from "./can-signal-replicate";
import fireConnection from "./fire-connection";
import getConnectionProtos from "./get-connection-protos";
import scanConnectionsBySource from "./scan-connections-by-source";
import setConnectionState from "./set-connection-state";
import getSignalWhitelist from "./get-signal-whitelist";
import fireSignal from "./fire-signal";

/** Every tool in the Signals & Connections category, in migration order. */
export const signalsTools: Tool[] = [
  listSignalConnections,
  getConnectionInfo,
  getSignalArguments,
  countSignalConnections,
  getConnectionConstants,
  getSignalArgumentsInfo,
  replicateSignal,
  findInstancesWithConnections,
  getConnectionUpvalues,
  canSignalReplicate,
  fireConnection,
  getConnectionProtos,
  scanConnectionsBySource,
  setConnectionState,
  getSignalWhitelist,
  fireSignal,
];
