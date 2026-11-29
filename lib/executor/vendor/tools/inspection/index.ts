import type { Tool } from "../../application/tool/tool";

import getInstanceTree from "./get-instance-tree";
import getInstanceProperties from "./get-instance-properties";
import getScriptContent from "./get-script-content";
import getConsoleOutput from "./get-console-output";
import searchInstances from "./search-instances";
import scriptGrep from "./script-grep";
import listAttributes from "./list-attributes";
import verifyPathExists from "./verify-path-exists";
import watchInstanceProperty from "./watch-instance-property";
import listInstanceSignals from "./list-instance-signals";
import traceConnectionFunction from "./trace-connection-function";
import diffInstanceSnapshot from "./diff-instance-snapshot";
import discoverPlayerValues from "./discover-player-values";

/** Every tool in the "Inspection" category, in registration order. */
export const inspectionTools: Tool[] = [
  getInstanceTree,
  getInstanceProperties,
  getScriptContent,
  getConsoleOutput,
  searchInstances,
  scriptGrep,
  listAttributes,
  verifyPathExists,
  watchInstanceProperty,
  listInstanceSignals,
  traceConnectionFunction,
  diffInstanceSnapshot,
  discoverPlayerValues,
];
