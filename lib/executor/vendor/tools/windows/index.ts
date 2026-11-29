import type { Tool } from "../../application/tool/tool";

import listRobloxWindows from "./list-roblox-windows";
import screenshotWindow from "./screenshot-window";

/** Every tool in the Windows category (server-host OS window operations). */
export const windowsTools: Tool[] = [listRobloxWindows, screenshotWindow];
