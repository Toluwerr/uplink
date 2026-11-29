import type { Tool } from "../../application/tool/tool";

import setInstanceProperty from "./set-instance-property";
import setAttribute from "./set-attribute";
import setPropertiesBulk from "./set-properties-bulk";
import createInstance from "./create-instance";
import cloneInstance from "./clone-instance";
import destroyInstance from "./destroy-instance";
import invokeMethod from "./invoke-method";
import fireRemote from "./fire-remote";
import dumpTable from "./dump-table";
import getThreadStack from "./get-thread-stack";

/** Every tool in the Actions category, in migration order. */
export const actionsTools: Tool[] = [
  setInstanceProperty,
  setAttribute,
  setPropertiesBulk,
  createInstance,
  cloneInstance,
  destroyInstance,
  invokeMethod,
  fireRemote,
  dumpTable,
  getThreadStack,
];
