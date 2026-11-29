import type { Tool } from "../../application/tool/tool";

import filterGc from "./filter-gc";
import getCallStack from "./get-call-stack";
import getStack from "./get-stack";
import getHiddenUi from "./get-hidden-ui";
import listRenderedInstances from "./list-rendered-instances";
import cacheInvalidate from "./cache-invalidate";
import cacheIsCached from "./cache-is-cached";
import cacheReplace from "./cache-replace";
import getScriptBytecode from "./get-script-bytecode";
import getScriptHash from "./get-script-hash";

/**
 * UNC "extras" that fold into existing categories: high-value executor
 * functions (filtergc, debug.getstack, gethui, getrendered, the cache library)
 * exposed as focused tools. Each tool sets its own category explicitly and guards
 * its executor function, so the set degrades cleanly on executors that lack them.
 */
export const voltExtrasTools: Tool[] = [
  filterGc,
  getCallStack,
  getStack,
  getHiddenUi,
  listRenderedInstances,
  cacheInvalidate,
  cacheIsCached,
  cacheReplace,
  getScriptBytecode,
  getScriptHash,
];
