import type { Tool } from "../../application/tool/tool";

import runLuau from "./run-luau";
import evalExpression from "./eval-expression";
import execute from "./execute";
import executeAndWait from "./execute-and-wait";
import batchExecute from "./batch-execute";
import profileCode from "./profile-code";
import measureMemory from "./measure-memory";
import runLoop from "./run-loop";
import runDeferred from "./run-deferred";
import runWithTimeout from "./run-with-timeout";
import executeFile from "./execute-file";
import playbookDelete from "./playbook-delete";
import playbookList from "./playbook-list";
import playbookRun from "./playbook-run";
import playbookSave from "./playbook-save";
import script from "./script";
import scriptFanout from "./script-fanout";
import vmReset from "./vm-reset";

/** Every tool in the Execution category. */
export const executionTools: Tool[] = [
  runLuau,
  evalExpression,
  execute,
  executeAndWait,
  batchExecute,
  profileCode,
  measureMemory,
  runLoop,
  runDeferred,
  runWithTimeout,
  executeFile,
  script,
  scriptFanout,
  vmReset,
  playbookSave,
  playbookList,
  playbookRun,
  playbookDelete,
];
