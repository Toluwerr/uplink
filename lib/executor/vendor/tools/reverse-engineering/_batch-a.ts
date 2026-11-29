import type { Tool } from "../../application/tool/tool";
import listGcTables from "./list-gc-tables";
import listGcThreads from "./list-gc-threads";
import listRegistryObjects from "./list-registry-objects";
import inspectInstanceMetatable from "./inspect-instance-metatable";
import listRuntimeModules from "./list-runtime-modules";
import findModuleScripts from "./find-module-scripts";
import getModuleSource from "./get-module-source";
import traceRequireCallers from "./trace-require-callers";
import findEventConnections from "./find-event-connections";
import scanRemoteListeners from "./scan-remote-listeners";
import findConstantsXref from "./find-constants-xref";
import findUpvalueXref from "./find-upvalue-xref";

/** Reverse Engineering — reverse-pack batch A (12 read-only runtime scans). */
export const reBatchA: Tool[] = [
  listGcTables,
  listGcThreads,
  listRegistryObjects,
  inspectInstanceMetatable,
  listRuntimeModules,
  findModuleScripts,
  getModuleSource,
  traceRequireCallers,
  findEventConnections,
  scanRemoteListeners,
  findConstantsXref,
  findUpvalueXref,
];
