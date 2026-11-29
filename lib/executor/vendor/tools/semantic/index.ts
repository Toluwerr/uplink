import type { Tool } from "../../application/tool/tool";

import semanticSearchScripts from "./semantic-search-scripts";
import getSemanticIndexStats from "./get-semantic-index-stats";
import clearSemanticIndex from "./clear-semantic-index";

/** Every tool in the "Semantic Search" category, in registration order. */
export const semanticTools: Tool[] = [
  semanticSearchScripts,
  getSemanticIndexStats,
  clearSemanticIndex,
];
