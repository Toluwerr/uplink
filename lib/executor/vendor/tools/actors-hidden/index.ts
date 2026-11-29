import type { Tool } from "../../application/tool/tool";
import findHiddenScripts from "./find-hidden-scripts";
import listActors from "./list-actors";
import getNilInstances from "./get-nil-instances";
import findRunningScripts from "./find-running-scripts";
import findHiddenInstances from "./find-hidden-instances";
import findHiddenGuis from "./find-hidden-guis";
import summarizeHiddenSurfaces from "./summarize-hidden-surfaces";
import findHiddenRemotes from "./find-hidden-remotes";
import getActorDetails from "./get-actor-details";
import findDetachedInstances from "./find-detached-instances";
import { actorStateTools } from "./actor-state";

/** Every Actors & Hidden tool, from read-only discovery through confirmed Actor/state operations. */
export const actorsHiddenTools: Tool[] = [
  findHiddenScripts,
  listActors,
  getNilInstances,
  findRunningScripts,
  findHiddenInstances,
  findHiddenGuis,
  summarizeHiddenSurfaces,
  findHiddenRemotes,
  getActorDetails,
  findDetachedInstances,
  ...actorStateTools,
];
