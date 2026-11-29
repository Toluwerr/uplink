import type { Tool } from "../../application/tool/tool";

import observeWorld from "./observe-world";
import resolveEntity from "./resolve-entity";
import smartTask from "./smart-task";
import assertState from "./assert-state";
import explainFailure from "./explain-failure";
import stateTransaction from "./state-transaction";
import teachMode from "./teach-mode";
import worldDelta from "./world-delta";

/** Grounded perception, adaptive execution, verification, recovery, and learning tools. */
export const intelligenceTools: Tool[] = [
  observeWorld,
  resolveEntity,
  smartTask,
  assertState,
  explainFailure,
  stateTransaction,
  teachMode,
  worldDelta,
];
