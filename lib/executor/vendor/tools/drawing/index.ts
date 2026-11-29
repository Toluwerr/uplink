import type { Tool } from "../../application/tool/tool";

import drawCreate from "./draw-create";
import drawUpdate from "./draw-update";
import drawRemove from "./draw-remove";
import drawClear from "./draw-clear";
import listDrawings from "./list-drawings";

/** Every tool in the Drawing category (executor `Drawing` library overlays). */
export const drawingTools: Tool[] = [drawCreate, drawUpdate, drawRemove, drawClear, listDrawings];
