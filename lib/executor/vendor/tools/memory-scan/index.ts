import type { Tool } from "../../application/tool/tool";

import findTablesByKey from "./find-tables-by-key";
import scanNumberRange from "./scan-number-range";
import readPathValue from "./read-path-value";
import writePathValue from "./write-path-value";
import findTableReferences from "./find-table-references";
import findStringInTables from "./find-string-in-tables";
import searchGcValue from "./search-gc-value";
import watchValue from "./watch-value";

/** Every tool in the Memory Scan category, in migration order. */
export const memoryScanTools: Tool[] = [
  findTablesByKey,
  scanNumberRange,
  readPathValue,
  writePathValue,
  findTableReferences,
  findStringInTables,
  searchGcValue,
  watchValue,
];
