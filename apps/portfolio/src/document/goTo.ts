import { navigate } from "@/router";
import { showTextOf } from "@/shell/pageText";

/** Brings the text of a page under the bar, which stays: its lens can slide there. */
export const goTo = async (path: string): Promise<void> => {
  if (path === location.pathname) return;

  navigate(path);

  if (await showTextOf(path)) scrollTo(0, 0);
  // Unless it was left for another meanwhile
  else if (location.pathname === path) location.reload();
};
