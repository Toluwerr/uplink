import type { Tool } from "../../application/tool/tool";

import getFastFlag from "./get-fast-flag";
import setFastFlag from "./set-fast-flag";
import getFpsCap from "./get-fps-cap";
import setFpsCap from "./set-fps-cap";
import getHwid from "./get-hwid";
import setClipboard from "./set-clipboard";
import queueOnTeleport from "./queue-on-teleport";
import clearQueueOnTeleport from "./clear-queue-on-teleport";
import saveInstance from "./save-instance";
import messageBox from "./message-box";
import toolSchema from "./tool-schema";
import toolPlan from "./tool-plan";
import agentContext from "./agent-context";
import agentRun from "./agent-run";
import agentMemory from "./agent-memory";
import toolQualityAudit from "./tool-quality-audit";

/** Miscellaneous executor utilities (FastFlags, FPS cap, HWID, clipboard, teleport queue, saveinstance, messagebox). */
export const utilityTools: Tool[] = [
  getFastFlag,
  setFastFlag,
  getFpsCap,
  setFpsCap,
  getHwid,
  setClipboard,
  queueOnTeleport,
  clearQueueOnTeleport,
  saveInstance,
  messageBox,
  toolSchema,
  toolPlan,
  agentContext,
  agentRun,
  agentMemory,
  toolQualityAudit,
];
