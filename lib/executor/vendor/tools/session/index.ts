import type { Tool } from "../../application/tool/tool";

import listClients from "./list-clients";
import selectClient from "./select-client";
import clearSelection from "./clear-selection";
import getActiveClient from "./get-active-client";
import getPlayers from "./get-players";
import getLocalPlayerInfo from "./get-local-player-info";
import discoverCharacter from "./discover-character";
import getPlaceDetails from "./get-place-details";

/** Every tool in the "Session & Client" category, in registration order. */
export const sessionTools: Tool[] = [
  listClients,
  selectClient,
  clearSelection,
  getActiveClient,
  getPlayers,
  getLocalPlayerInfo,
  discoverCharacter,
  getPlaceDetails,
];
