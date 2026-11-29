import type { Tool } from "../../application/tool/tool";
import { reBatchA } from "./_batch-a";
import { reBatchB } from "./_batch-b";
import { reBatchC } from "./_batch-c";

/** Every Reverse Engineering tool (the reverse-pack split + standalone GC tools). */
export const reverseEngineeringTools: Tool[] = [...reBatchA, ...reBatchB, ...reBatchC];
