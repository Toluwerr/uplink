import type { Tool } from "../../application/tool/tool";

import listGcFunctions from "./list-gc-functions";
import lookupFunction from "./lookup-function";
import getFunctionUpvalues from "./get-function-upvalues";
import findFunctionsByConstant from "./find-functions-by-constant";
import compareGcSnapshots from "./compare-gc-snapshots";

/** Reverse Engineering — standalone batch C (getgc discovery / inspection). */
export const reBatchC: Tool[] = [
  listGcFunctions,
  lookupFunction,
  getFunctionUpvalues,
  findFunctionsByConstant,
  compareGcSnapshots,
];
