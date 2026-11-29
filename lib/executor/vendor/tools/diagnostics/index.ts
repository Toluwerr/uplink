import type { Tool } from "../../application/tool/tool";
import getExecutorInfo from "./get-executor-info";
import getGameInfo from "./get-game-info";
import testCapabilities from "./test-capabilities";
import getAnticheatSurfaces from "./get-anticheat-surfaces";
import executionFootprintAudit from "./execution-footprint-audit";
import getInstanceCounts from "./get-instance-counts";
import getMemoryStats from "./get-memory-stats";
import getRenderStats from "./get-render-stats";
import bridgeStatus from "./bridge-status";
import getConnectorDiagnostics from "./get-connector-diagnostics";
import sessionList from "./session-list";
import sessionShow from "./session-show";
import sessionReplay from "./session-replay";

/** Every Diagnostics tool (Wave 0 exemplars + the migrated census/recon set). */
export const diagnosticsTools: Tool[] = [
  getExecutorInfo,
  getGameInfo,
  testCapabilities,
  getAnticheatSurfaces,
  executionFootprintAudit,
  getInstanceCounts,
  getMemoryStats,
  getRenderStats,
  bridgeStatus,
  getConnectorDiagnostics,
  sessionList,
  sessionShow,
  sessionReplay,
];
