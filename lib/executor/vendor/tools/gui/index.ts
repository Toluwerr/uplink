import type { Tool } from "../../application/tool/tool";

import listGuiElements from "./list-gui-elements";
import getGuiText from "./get-gui-text";
import setGuiText from "./set-gui-text";
import clickButton from "./click-button";
import typeTextBox from "./type-text-box";
import fireProximityPrompt from "./fire-proximity-prompt";
import fireClickDetector from "./fire-click-detector";
import pressKey from "./press-key";
import virtualInput from "./virtual-input";
import cameraControl from "./camera-control";

/** Every tool in the GUI category, in migration order. */
export const guiTools: Tool[] = [
  listGuiElements,
  getGuiText,
  setGuiText,
  clickButton,
  typeTextBox,
  fireProximityPrompt,
  fireClickDetector,
  pressKey,
  virtualInput,
  cameraControl,
];
