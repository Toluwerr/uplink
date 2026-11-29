import type { Tool } from "../../application/tool/tool";

import packetSpy from "./packet-spy";
import sendPacket from "./send-packet";
import blockPackets from "./block-packets";
import httpRequest from "./http-request";
import wsConnect from "./ws-connect";
import wsSend from "./ws-send";
import wsReceive from "./ws-receive";
import wsClose from "./ws-close";
import wsList from "./ws-list";

/**
 * Low-level RakNet packet tools, the outbound HTTP request tool, and the WebSocket
 * tools (ws-connect/send/receive/close/list).
 */
export const networkTools: Tool[] = [
  packetSpy,
  sendPacket,
  blockPackets,
  httpRequest,
  wsConnect,
  wsSend,
  wsReceive,
  wsClose,
  wsList,
];
