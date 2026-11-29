import type { Tool } from "../../application/tool/tool";

import hookAndLogFunction from "./hook-and-log-function";
import callClosure from "./call-closure";
import countFunctionCalls from "./count-function-calls";
import spoofFunctionReturn from "./spoof-function-return";
import blockFunction from "./block-function";
import traceCallDurations from "./trace-call-durations";
import captureLogOutput from "./capture-log-output";
import watchPropertyChanges from "./watch-property-changes";

/** Every tool in the Instrumentation category, in migration order. */
export const instrumentationTools: Tool[] = [
  hookAndLogFunction,
  callClosure,
  countFunctionCalls,
  spoofFunctionReturn,
  blockFunction,
  traceCallDurations,
  captureLogOutput,
  watchPropertyChanges,
];
