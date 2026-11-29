import type { Tool } from "../../application/tool/tool";
import scanProtoFunctions from "./scan-proto-functions";
import getFunctionProtos from "./get-function-protos";
import dumpFunctionEnv from "./dump-function-env";
import listGlobalEnvKeys from "./list-global-env-keys";
import scanHookSurfaces from "./scan-hook-surfaces";
import scanNetworkEndpoints from "./scan-network-endpoints";
import findPathReferences from "./find-path-references";
import listScriptActors from "./list-script-actors";
import findBytecodeSizeOutliers from "./find-bytecode-size-outliers";
import scanClosuresBySource from "./scan-closures-by-source";
import scanClosuresByName from "./scan-closures-by-name";
import summarizeRuntimeSurfaces from "./summarize-runtime-surfaces";

export const reBatchB: Tool[] = [
  scanProtoFunctions,
  getFunctionProtos,
  dumpFunctionEnv,
  listGlobalEnvKeys,
  scanHookSurfaces,
  scanNetworkEndpoints,
  findPathReferences,
  listScriptActors,
  findBytecodeSizeOutliers,
  scanClosuresBySource,
  scanClosuresByName,
  summarizeRuntimeSurfaces,
];
