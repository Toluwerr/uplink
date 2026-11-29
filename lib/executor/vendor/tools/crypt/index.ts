import type { Tool } from "../../application/tool/tool";

import cryptBase64Encode from "./crypt-base64-encode";
import cryptBase64Decode from "./crypt-base64-decode";
import cryptHash from "./crypt-hash";
import cryptEncrypt from "./crypt-encrypt";
import cryptDecrypt from "./crypt-decrypt";
import cryptGenerateKey from "./crypt-generate-key";
import cryptGenerateBytes from "./crypt-generate-bytes";

/** Every tool in the Crypt category (executor `crypt` library). */
export const cryptTools: Tool[] = [
  cryptBase64Encode,
  cryptBase64Decode,
  cryptHash,
  cryptEncrypt,
  cryptDecrypt,
  cryptGenerateKey,
  cryptGenerateBytes,
];
