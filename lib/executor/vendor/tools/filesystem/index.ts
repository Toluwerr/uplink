import type { Tool } from "../../application/tool/tool";

import readFile from "./read-file";
import writeFile from "./write-file";
import appendFile from "./append-file";
import listFiles from "./list-files";
import makeFolder from "./make-folder";
import deleteFile from "./delete-file";
import deleteFolder from "./delete-folder";
import fileExists from "./file-exists";
import loadFile from "./load-file";
import getCustomAsset from "./get-custom-asset";

/** Every tool in the Filesystem category (executor-side workspace file I/O). */
export const filesystemTools: Tool[] = [
  readFile,
  writeFile,
  appendFile,
  listFiles,
  makeFolder,
  deleteFile,
  deleteFolder,
  fileExists,
  loadFile,
  getCustomAsset,
];
