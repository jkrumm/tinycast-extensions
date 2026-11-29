// The no-view commands, bound to Raycast: one-liner command bodies such as
// `export default scanCommand("fronts");`. The HUD shows paper's own message.

import { showHUD } from "@raycast/api";
import { selectedFinderPaths } from "../print/finder";
import { Sides, cancelAllPrints, printPaths } from "./actions";
import { runPaper } from "./run";

export const printSelectionCommand = (sides: Sides) => async () => {
  const paths = await selectedFinderPaths();
  await showHUD((await printPaths(sides, paths, runPaper)).message);
};

export const cancelPrintsCommand = async () => {
  await showHUD((await cancelAllPrints(runPaper)).message);
};
