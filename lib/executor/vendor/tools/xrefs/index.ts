import type { Tool } from "../../application/tool/tool";

import listStrings from "./list-strings";
import findStringXrefs from "./find-string-xrefs";
import findGlobalXrefs from "./find-global-xrefs";
import findFunctionsByComplexity from "./find-functions-by-complexity";
import findFunctionXrefs from "./find-function-xrefs";
import findInstanceXrefs from "./find-instance-xrefs";
import findRemoteXrefs from "./find-remote-xrefs";
import buildCallGraph from "./build-call-graph";
import disassembleFunction from "./disassemble-function";
import findDuplicateFunctions from "./find-duplicate-functions";
import searchBytecode from "./search-bytecode";
import findUpvalueSharing from "./find-upvalue-sharing";

/** Every tool in the "Disassembly & Xrefs" category, in registration order. */
export const xrefsTools: Tool[] = [
  listStrings,
  findStringXrefs,
  findGlobalXrefs,
  findFunctionsByComplexity,
  findFunctionXrefs,
  findInstanceXrefs,
  findRemoteXrefs,
  buildCallGraph,
  disassembleFunction,
  findDuplicateFunctions,
  searchBytecode,
  findUpvalueSharing,
];
