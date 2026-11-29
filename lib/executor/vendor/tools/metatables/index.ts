import type { Tool } from "../../application/tool/tool";

import getMetatable from "./get-metatable";
import getMetamethod from "./get-metamethod";
import isReadonly from "./is-readonly";
import compareInstances from "./compare-instances";
import setMetatableReadonly from "./set-metatable-readonly";
import setRawmetatable from "./set-rawmetatable";
import hookMetamethod from "./hook-metamethod";
import inspectClosure from "./inspect-closure";
import getClosureConstants from "./get-closure-constants";
import getClosureUpvalues from "./get-closure-upvalues";
import getClosureProtos from "./get-closure-protos";
import getScriptClosure from "./get-script-closure";
import setClosureUpvalue from "./set-closure-upvalue";
import setClosureConstant from "./set-closure-constant";
import hookFunction from "./hook-function";
import getScriptEnv from "./get-script-env";
import getFunctionEnv from "./get-function-env";
import listHooks from "./list-hooks";
import restoreHook from "./restore-hook";
import { closurePrimitiveTools } from "./closure-primitives";

/** Every tool in the "Metatables & Closures" category, in registration order. */
export const metatablesTools: Tool[] = [
  getMetatable,
  getMetamethod,
  isReadonly,
  compareInstances,
  setMetatableReadonly,
  setRawmetatable,
  hookMetamethod,
  inspectClosure,
  getClosureConstants,
  getClosureUpvalues,
  getClosureProtos,
  getScriptClosure,
  setClosureUpvalue,
  setClosureConstant,
  hookFunction,
  getScriptEnv,
  getFunctionEnv,
  listHooks,
  restoreHook,
  ...closurePrimitiveTools,
];
