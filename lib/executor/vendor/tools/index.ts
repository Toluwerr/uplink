import type { Tool } from "../application/tool/tool";

import { sessionTools } from "./session/index";
import { executionTools } from "./execution/index";
import { diagnosticsTools } from "./diagnostics/index";
import { inspectionTools } from "./inspection/index";
import { signalsTools } from "./signals/index";
import { metatablesTools } from "./metatables/index";
import { xrefsTools } from "./xrefs/index";
import { reverseEngineeringTools } from "./reverse-engineering/index";
import { actionsTools } from "./actions/index";
import { guiTools } from "./gui/index";
import { remoteSpyTools } from "./remote-spy/index";
import { instrumentationTools } from "./instrumentation/index";
import { actorsHiddenTools } from "./actors-hidden/index";
import { memoryScanTools } from "./memory-scan/index";
import { windowsTools } from "./windows/index";
import { semanticTools } from "./semantic/index";
import { filesystemTools } from "./filesystem/index";
import { cryptTools } from "./crypt/index";
import { drawingTools } from "./drawing/index";
import { voltExtrasTools } from "./volt-extras/index";
import { networkTools } from "./network/index";
import { utilityTools } from "./utility/index";
import { intelligenceTools } from "./intelligence/index";

/**
 * The single, ordered list of every built-in tool, one array per category. The
 * composition root passes this straight to {@link ToolRegistry.registerAll}.
 * Adding a category = import its array and spread it here; the registry rejects
 * duplicate names at boot.
 */
export function allTools(): Tool[] {
  return [
    ...sessionTools,
    ...executionTools,
    ...diagnosticsTools,
    ...inspectionTools,
    ...signalsTools,
    ...metatablesTools,
    ...xrefsTools,
    ...reverseEngineeringTools,
    ...actionsTools,
    ...guiTools,
    ...remoteSpyTools,
    ...instrumentationTools,
    ...actorsHiddenTools,
    ...memoryScanTools,
    ...windowsTools,
    ...semanticTools,
    ...filesystemTools,
    ...cryptTools,
    ...drawingTools,
    ...voltExtrasTools,
    ...networkTools,
    ...utilityTools,
    ...intelligenceTools,
  ];
}
